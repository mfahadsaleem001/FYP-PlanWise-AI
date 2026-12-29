import csv
import io
import json
import time
from decimal import Decimal
from typing import Any, Optional

from fastapi import (
    APIRouter,
    Depends,
    File,
    Form,
    HTTPException,
    Query,
    UploadFile,
    status,
)
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models.model_inference_log import ModelInferenceLog
from app.models.user import User
from app.risk_model import predict_risk, train_risk_full_pipeline_from_records
from app.services.activity_log_service import create_activity_log

router = APIRouter(prefix="/api", tags=["Risk Assessment"])


class RiskRequest(BaseModel):
    team_size: int | None = Field(default=None, ge=1, le=100)
    complexity: str = Field(default="Medium")
    features_count: int = Field(default=20, ge=1, le=500)
    tech_type: str = Field(default="Web")
    deadline_days: float = Field(default=30, gt=0)
    estimated_days: float = Field(default=30, gt=0)
    description: str = Field(default="")
    project_id: Optional[int] = Field(default=None, ge=1)


def _record_activity_safe(
    db: Session,
    *,
    user_id: int | None,
    action: str,
    description: str,
    category: str,
) -> None:
    if user_id is None:
        return
    try:
        with db.begin_nested():
            create_activity_log(
                db=db,
                user_id=int(user_id),
                action=action,
                category=category,
                description=description,
            )
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass


def _record_risk_api_log(
    db: Session,
    user_id: int,
    project_id: int,
    risk_result: dict,
    latency_ms: float,
    had_error: bool = False,
) -> None:
    """
    Records Risk Classification Model (#4) inference into model_inference_logs
    using a savepoint so logging failures never disturb the user's response.
    """
    confidence_raw = risk_result.get("confidence")
    confidence_val = None
    if confidence_raw is not None:
        try:
            confidence_val = Decimal(
                str(str(confidence_raw).replace("%", "").strip())
            )
        except Exception:
            confidence_val = None

    summary = (
        f"Risk: {risk_result.get('risk_level', 'Unknown')} "
        f"({risk_result.get('risk_score', 0)}/100)"
    )[:120]

    log_entry = ModelInferenceLog(
        model_id=4,
        model_version="v0.8.5",
        project_id=int(project_id or 0),
        user_id=int(user_id),
        prediction_summary=summary,
        confidence_pct=confidence_val,
        latency_ms=Decimal(str(round(max(latency_ms, 0.1), 2))),
        had_error=had_error,
    )
    try:
        with db.begin_nested():
            db.add(log_entry)
            db.flush()
        db.commit()
    except Exception:
        try:
            db.rollback()
        except Exception:
            pass


def _parse_risk_csv_records(raw_bytes: bytes) -> list[dict[str, Any]]:
    if not raw_bytes:
        raise ValueError("Uploaded CSV file empty hai.")

    decoded = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames:
        raise ValueError("CSV file mein header row nahi mila.")

    normalized_fields = {name.strip().lower(): name for name in reader.fieldnames if name}
    if "risk_level" not in normalized_fields:
        raise ValueError("Uploaded CSV mein 'risk_level' column hona zaroori hai.")

    records: list[dict[str, Any]] = []
    for idx, row in enumerate(reader, start=1):
        cleaned: dict[str, Any] = {}
        for k, v in row.items():
            if k is None:
                continue
            key = k.strip().lower()
            val = v.strip() if isinstance(v, str) else v
            if key == "raw_payload" and isinstance(val, str) and val:
                try:
                    cleaned[key] = json.loads(val)
                except Exception:
                    cleaned[key] = val
            else:
                cleaned[key] = val

        if not cleaned.get("risk_level"):
            continue
        cleaned.setdefault("project_id", f"CSV-{idx}")
        records.append(cleaned)

    if not records:
        raise ValueError("Uploaded CSV mein koi valid labeled 'risk_level' row nahi mili.")
    return records


def _execute_risk_training_and_log(
    *,
    db: Session,
    records: list[dict[str, Any]],
    test_size: float,
    dataset_source: str,
    actor_user_id: int | None = None,
) -> dict[str, Any]:
    try:
        result = train_risk_full_pipeline_from_records(
            records=records,
            test_size=test_size,
        )
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    try:
        db.execute(
            text(
                """
                INSERT INTO model_training_runs (
                    model_name, model_type, status, trained_at, dataset_rows, training_rows, testing_rows,
                    accuracy_pct, macro_f1, dataset_source, artifact_path
                )
                VALUES (
                    :model_name, :model_type, :status, NOW(), :dataset_rows, :training_rows, :testing_rows,
                    :accuracy_pct, :macro_f1, :dataset_source, :artifact_path
                )
                """
            ),
            {
                "model_name": "Risk Classification Model",
                "model_type": "risk_classifier",
                "status": "completed",
                "dataset_rows": result.get("samples", len(records)),
                "training_rows": result.get("train_samples"),
                "testing_rows": result.get("test_samples"),
                "accuracy_pct": result.get("accuracy_pct"),
                "macro_f1": result.get("macro_f1"),
                "dataset_source": dataset_source,
                "artifact_path": result.get("artifact_path"),
            },
        )
        db.commit()
    except Exception:
        db.rollback()

    _record_activity_safe(
        db=db,
        user_id=actor_user_id,
        action="report_generated",
        category="system",
        description=f"Risk model trained on {len(records)} records ({dataset_source}).",
    )

    return result


@router.post("/calculate-risk")
def calculate_risk_endpoint(
    body: RiskRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    payload = body.model_dump(exclude={"project_id"})
    start_ts = time.perf_counter()
    had_error = False
    risk_result: dict = {}

    try:
        risk_result = predict_risk(payload)
        return risk_result
    except Exception:
        had_error = True
        raise
    finally:
        elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
        _record_risk_api_log(
            db=db,
            user_id=current_user.id,
            project_id=body.project_id or 0,
            risk_result=risk_result,
            latency_ms=elapsed_ms,
            had_error=had_error,
        )
        if not had_error:
            risk_level = str(risk_result.get("risk_level", "")).lower()
            if risk_level in {"high", "critical"}:
                project_label = (
                    f"project #{body.project_id}"
                    if body.project_id
                    else f"{body.tech_type} ({body.complexity})"
                )
                _record_activity_safe(
                    db=db,
                    user_id=current_user.id,
                    action="risk_detected",
                    category="system",
                    description=(
                        f"High-risk issue detected for {project_label} "
                        f"({risk_result.get('risk_score', 0)}/100)."
                    ),
                )


@router.post("/risk/train")
def train_risk_endpoint(
    test_size: float = Query(default=0.2, ge=0.05, le=0.40),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    rows = db.execute(
        text(
            """
            SELECT
                project_id,
                project_type,
                complexity_level,
                team_size,
                estimated_timeline_months,
                complexity_score,
                stakeholder_count,
                requirement_stability,
                risk_level,
                source,
                raw_payload
            FROM risk_training_records
            WHERE risk_level IS NOT NULL
            ORDER BY id ASC
            """
        )
    ).mappings().all()

    records = [dict(r) for r in rows]
    if not records:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No historical risk records found in risk_training_records.",
        )

    dataset_source = "risk_training_records:kaggle_project_risk_raw:raw_payload_50f"
    result = _execute_risk_training_and_log(
        db=db,
        records=records,
        test_size=test_size,
        dataset_source=dataset_source,
        actor_user_id=current_admin.id,
    )

    return {
        "status": "trained",
        "source": "risk_training_records",
        "dataset_source": dataset_source,
        "records_loaded": len(records),
        "training_result": result,
    }


@router.post("/risk/train-upload")
async def train_risk_upload_endpoint(
    file: UploadFile = File(...),
    test_size: float = Form(default=0.2),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
):
    if not (0.05 <= test_size <= 0.40):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="test_size 0.05 aur 0.40 ke darmiyan hona chahiye.",
        )

    filename = (file.filename or "risk_dataset.csv").strip()
    if not filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Risk model training ke liye sirf .csv file allowed hai.",
        )

    raw_bytes = await file.read()
    try:
        records = _parse_risk_csv_records(raw_bytes)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    dataset_source = f"upload:{filename}"
    result = _execute_risk_training_and_log(
        db=db,
        records=records,
        test_size=test_size,
        dataset_source=dataset_source,
        actor_user_id=current_admin.id,
    )

    return {
        "status": "trained",
        "source": "uploaded_csv",
        "dataset_source": dataset_source,
        "records_loaded": len(records),
        "training_result": result,
    }
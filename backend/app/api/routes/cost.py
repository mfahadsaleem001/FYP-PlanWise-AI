import csv
import io
import time
from decimal import Decimal
from typing import Any, Literal, Optional

import pandas as pd
from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    UploadFile,
    status,
)
from pydantic import BaseModel, Field
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.services.project_profile import project_category
from app.cost_model import predict_project_cost, train_cost_model
from app.database.connection import get_db
from app.models.model_inference_log import ModelInferenceLog
from app.models.user import User
from app.services.activity_log_service import create_activity_log

router = APIRouter(prefix="/api", tags=["Cost Estimation"])


class CostEstimateRequest(BaseModel):
    effort_hours: float = Field(..., gt=0)
    complexity: Literal["Small", "Medium", "Large"]
    project_type: str = Field(default="Other", min_length=1, max_length=80)
    description: str = Field(default="", max_length=10000)
    team_size: int = Field(default=2, ge=1)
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


def _record_cost_inference_log(
    db: Session,
    user_id: int,
    project_id: int,
    cost_result: dict,
    latency_ms: float,
    had_error: bool = False,
) -> None:
    """
    Records Cost Estimation Model (#5) inference into model_inference_logs
    using a savepoint so logging failures never disturb the user's response.
    """
    total_cost = cost_result.get("estimated_total_cost")
    if total_cost is None:
        total_cost = cost_result.get("total_cost_pkr", cost_result.get("total_cost", 0))

    currency = cost_result.get("currency", "PKR")
    summary = f"{currency} {total_cost}"[:120]

    confidence_raw = cost_result.get("confidence")
    confidence_val = None
    if confidence_raw is not None:
        try:
            confidence_val = Decimal(
                str(str(confidence_raw).replace("%", "").strip())
            )
        except Exception:
            confidence_val = None

    log_entry = ModelInferenceLog(
        model_id=5,
        model_version="v1.0.0",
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


def _parse_cost_csv_dataframe(raw_bytes: bytes) -> pd.DataFrame:
    if not raw_bytes:
        raise ValueError("Uploaded CSV file empty hai.")

    decoded = raw_bytes.decode("utf-8-sig", errors="replace")
    reader = csv.DictReader(io.StringIO(decoded))
    if not reader.fieldnames:
        raise ValueError("CSV file mein header row nahi mila.")

    rows: list[dict[str, Any]] = []
    for raw_row in reader:
        normalized = {
            k.strip().lower(): (v.strip() if isinstance(v, str) else v)
            for k, v in raw_row.items()
            if k is not None
        }
        effort_val = (
            normalized.get("effort_hours")
            or normalized.get("hours")
            or normalized.get("estimated_hours")
        )
        cost_val = (
            normalized.get("actual_cost")
            or normalized.get("actual_cost_pkr")
            or normalized.get("cost_pkr")
            or normalized.get("cost")
        )
        if effort_val is None or cost_val is None:
            continue

        try:
            effort_num = float(effort_val)
            cost_num = float(cost_val)
        except (TypeError, ValueError):
            continue

        if effort_num <= 0 or cost_num <= 0:
            continue

        complexity = (normalized.get("complexity") or "Medium").strip().title()
        if complexity not in {"Small", "Medium", "Large"}:
            complexity = "Medium"

        project_type = project_category(normalized.get("project_type"))
        rows.append(
            {
                "effort_hours": effort_num,
                "complexity": complexity,
                "project_type": project_type,
                "actual_cost": cost_num,
            }
        )

    if not rows:
        raise ValueError(
            "Uploaded CSV mein valid 'effort_hours' aur 'actual_cost' (ya 'cost_pkr') columns/rows nahi mile."
        )

    return pd.DataFrame(rows)


def _execute_cost_training_and_log(
    *,
    db: Session,
    df: pd.DataFrame,
    dataset_source: str,
    actor_user_id: int | None = None,
) -> dict[str, Any]:
    try:
        result = train_cost_model(df=df)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    train_rows = int(result.get("training_rows", len(df))) if isinstance(result, dict) else len(df)
    test_rows = int(result.get("testing_rows", 0)) if isinstance(result, dict) else 0
    r2_val = result.get("r2") if isinstance(result, dict) else None
    artifact_path_val = result.get("artifact_path") if isinstance(result, dict) else None

    try:
        db.execute(
            text(
                """
                INSERT INTO model_training_runs (
                    model_name, model_type, status, trained_at, dataset_rows, training_rows, testing_rows,
                    r2, dataset_source, artifact_path
                )
                VALUES (
                    :model_name, :model_type, :status, NOW(), :dataset_rows, :training_rows, :testing_rows,
                    :r2, :dataset_source, :artifact_path
                )
                """
            ),
            {
                "model_name": "Cost Estimation Model (Log-Calibrated HGB)",
                "model_type": "cost_estimator",
                "status": "completed",
                "dataset_rows": len(df),
                "training_rows": train_rows,
                "testing_rows": test_rows,
                "r2": r2_val,
                "dataset_source": dataset_source,
                "artifact_path": artifact_path_val,
            },
        )
        db.commit()
    except Exception:
        db.rollback()

    return result if isinstance(result, dict) else {"result": result}


@router.post("/cost/train")
def train_cost_endpoint(
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> dict:
    rows = db.execute(
        text(
            """
            SELECT effort_hours, complexity, project_type, actual_cost_pkr AS actual_cost
            FROM cost_training_records
            WHERE actual_cost_pkr > 0
            ORDER BY id ASC
            """
        )
    ).mappings().all()

    if not rows:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No historical cost records found in cost_training_records.",
        )

    df = pd.DataFrame([dict(r) for r in rows])
    dataset_source = "cost_training_records:risk_training_records_usd_fx"
    result = _execute_cost_training_and_log(
        db=db,
        df=df,
        dataset_source=dataset_source,
        actor_user_id=current_admin.id,
    )

    return {
        "status": "trained",
        "source": "cost_training_records",
        "dataset_source": dataset_source,
        "records_loaded": len(df),
        "training_result": result,
    }


@router.post("/cost/train-upload")
async def train_cost_upload_endpoint(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_admin: User = Depends(require_admin),
) -> dict:
    filename = (file.filename or "cost_dataset.csv").strip()
    if not filename.lower().endswith(".csv"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cost model training ke liye sirf .csv file allowed hai.",
        )

    raw_bytes = await file.read()
    try:
        df = _parse_cost_csv_dataframe(raw_bytes)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=str(exc),
        ) from exc

    dataset_source = f"upload:{filename}"
    result = _execute_cost_training_and_log(
        db=db,
        df=df,
        dataset_source=dataset_source,
        actor_user_id=current_admin.id,
    )

    return {
        "status": "trained",
        "source": "uploaded_csv",
        "dataset_source": dataset_source,
        "records_loaded": len(df),
        "training_result": result,
    }


@router.post("/estimate-cost")
def estimate_cost_endpoint(
    payload: CostEstimateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict:
    start_ts = time.perf_counter()
    had_error = False
    cost_result: dict = {}

    try:
        cost_result = predict_project_cost(
            effort_hours=payload.effort_hours,
            complexity=payload.complexity,
            project_type=payload.project_type,
            description=payload.description,
            team_size=payload.team_size,
        )
        return {
            "effort_hours": payload.effort_hours,
            "complexity": payload.complexity,
            "project_type": project_category(payload.project_type),
            **cost_result,
        }
    except Exception:
        had_error = True
        raise
    finally:
        elapsed_ms = (time.perf_counter() - start_ts) * 1000.0
        _record_cost_inference_log(
            db=db,
            user_id=current_user.id,
            project_id=payload.project_id or 0,
            cost_result=cost_result,
            latency_ms=elapsed_ms,
            had_error=had_error,
        )
        if not had_error:
            total_cost = cost_result.get("estimated_total_cost")
            if total_cost is None:
                total_cost = cost_result.get("total_cost_pkr", cost_result.get("total_cost", 0))
            currency = cost_result.get("currency", "PKR")
            project_label = (
                f"project #{payload.project_id}"
                if payload.project_id
                else f"{payload.project_type} ({payload.complexity})"
            )
            _record_activity_safe(
                db=db,
                user_id=current_user.id,
                action="estimate_generated",
                category="project",
                description=f"Cost estimate generated for {project_label}: {currency} {total_cost}.",
            )
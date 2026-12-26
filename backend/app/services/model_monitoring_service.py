from pathlib import Path
import warnings
from typing import Any
import joblib
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.model_training_run import ModelTrainingRun
from app.models.model_version import ModelVersion
from app.models.registered_model import RegisteredModel
from app.schemas.model_monitoring import (
    ArtifactDiagnostics,
    MissingMonitoringCapabilities,
    MonitoredModelItem,
    MonitoredModelsResponse,
    MonitoringSummaryResponse,
    ModelVersionSummary,
    TrainingRunItem,
    TrainingRunsResponse,
    VersionComparisonItem,
    VersionComparisonResponse,
)

MODEL_TYPE_ALIASES: dict[int, set[str]] = {
    1: {"effort", "effort_estimator", "effort_model", "baseline_effort"},
    2: {"semantic_effort", "complexity", "complexity_classifier", "josse_effort"},
    3: {"scope", "scope_classifier", "josse_scope"},
    4: {"risk", "risk_model", "risk_assessment"},
    5: {"cost", "cost_estimator", "cost_model"},
}


def _inspect_artifact(artifact_path_str: str) -> ArtifactDiagnostics:
    artifact_path = Path(artifact_path_str) if artifact_path_str else Path("")
    file_exists = bool(artifact_path_str) and artifact_path.exists() and artifact_path.is_file()

    if not file_exists:
        return ArtifactDiagnostics(
            artifact_path=artifact_path_str or "",
            file_exists=False,
            loadable=False,
            is_dict_artifact=False,
            diagnostics_note="Artifact file does not exist on disk.",
        )

    version_warning_detected = False
    warning_messages: list[str] = []

    try:
        with warnings.catch_warnings(record=True) as caught_warnings:
            warnings.simplefilter("always")
            loaded_obj = joblib.load(artifact_path)

        for w in caught_warnings:
            msg = str(w.message)
            warning_messages.append(msg)
            if "InconsistentVersionWarning" in w.category.__name__ or "version" in msg.lower():
                version_warning_detected = True
    except Exception as exc:
        return ArtifactDiagnostics(
            artifact_path=artifact_path_str,
            file_exists=True,
            loadable=False,
            is_dict_artifact=False,
            diagnostics_note=f"Artifact file exists but failed to load: {exc}",
        )

    is_dict_artifact = isinstance(loaded_obj, dict)
    model_type_in_artifact = loaded_obj.get("model_type") if is_dict_artifact else None
    target_unit_in_artifact = loaded_obj.get("target_unit") if is_dict_artifact else None
    trained_at_raw = loaded_obj.get("trained_at") if is_dict_artifact else None
    trained_at_in_artifact = str(trained_at_raw) if trained_at_raw is not None else None

    notes: list[str] = []
    if version_warning_detected:
        notes.append("Scikit-learn version warning detected during artifact load.")
    if warning_messages and not version_warning_detected:
        notes.append("; ".join(warning_messages))
    if not notes:
        notes.append("Artifact loaded cleanly without warnings.")

    return ArtifactDiagnostics(
        artifact_path=artifact_path_str,
        file_exists=True,
        loadable=True,
        is_dict_artifact=is_dict_artifact,
        model_type_in_artifact=model_type_in_artifact,
        target_unit_in_artifact=target_unit_in_artifact,
        trained_at_in_artifact=trained_at_in_artifact,
        version_warning_detected=version_warning_detected,
        diagnostics_note=" ".join(notes),
    )


def _to_training_run_item(run: ModelTrainingRun) -> TrainingRunItem:
    payload: dict[str, Any] = {
        "id": run.id,
        "model_name": run.model_name,
        "model_type": run.model_type,
        "status": run.status,
        "trained_at": run.trained_at,
        "dataset_rows": run.dataset_rows,
        "training_rows": run.training_rows,
        "testing_rows": run.testing_rows,
        "training_projects": run.training_projects,
        "testing_projects": run.testing_projects,
        "mae_hours": run.mae_hours,
        "rmse_hours": run.rmse_hours,
        "r2": run.r2,
        "baseline_mae_hours": run.baseline_mae_hours,
        "error_message": run.error_message,
    }
    fields = getattr(TrainingRunItem, "model_fields", {})
    if "dataset_source" in fields:
        payload["dataset_source"] = getattr(run, "dataset_source", None)
    if "artifact_path" in fields:
        payload["artifact_path"] = getattr(run, "artifact_path", None)
    if "accuracy_pct" in fields:
        payload["accuracy_pct"] = getattr(run, "accuracy_pct", None)
    if "macro_f1" in fields:
        payload["macro_f1"] = getattr(run, "macro_f1", None)
    return TrainingRunItem(**payload)


def _match_run_to_model(model: RegisteredModel, runs: list[ModelTrainingRun]) -> ModelTrainingRun | None:
    model_num = getattr(model, "model_id", None)
    aliases = MODEL_TYPE_ALIASES.get(model_num or -1, set())
    model_type_norm = (model.model_type or "").strip().lower()
    model_name_norm = (model.model_name or "").strip().lower()

    for run in runs:
        run_type = (run.model_type or "").strip().lower()
        run_name = (run.model_name or "").strip().lower()
        if run_type and run_type == model_type_norm:
            return run
        if aliases and (run_type in aliases or any(a in run_name for a in aliases)):
            return run
        if model_name_norm and run_name == model_name_norm:
            return run
    return None


def _compute_effective_status(base_status: str | None, latest_run: ModelTrainingRun | None) -> str:
    if latest_run is None:
        return base_status or "Monitoring"
    status_norm = (latest_run.status or "").strip().lower()
    if status_norm in {"failed", "error"}:
        return "Needs Review"
    if status_norm in {"running", "queued", "retraining"}:
        return "Retraining"
    if latest_run.r2 is not None and latest_run.r2 < 0:
        return "Needs Review"
    return "Healthy"


def _fetch_inference_stats(db: Session) -> dict[int, dict[str, Any]]:
    try:
        rows = db.execute(
            text(
                """
                SELECT
                    model_id,
                    COUNT(*) AS total_calls,
                    AVG(latency_ms) AS avg_latency_ms,
                    SUM(CASE WHEN had_error THEN 1 ELSE 0 END) AS error_calls
                FROM model_inference_logs
                GROUP BY model_id
                """
            )
        ).mappings().all()
    except Exception:
        return {}

    stats: dict[int, dict[str, Any]] = {}
    for r in rows:
        mid = r.get("model_id")
        if mid is None:
            continue
        total_calls = int(r.get("total_calls") or 0)
        error_calls = int(r.get("error_calls") or 0)
        avg_lat = r.get("avg_latency_ms")
        stats[int(mid)] = {
            "total_calls": total_calls,
            "avg_latency_ms": round(float(avg_lat), 2) if avg_lat is not None else None,
            "error_rate_pct": round((error_calls / total_calls) * 100.0, 2) if total_calls else 0.0,
        }
    return stats


def get_monitoring_summary(db: Session) -> MonitoringSummaryResponse:
    registered_models_count = db.query(RegisteredModel).count()
    training_runs_count = db.query(ModelTrainingRun).count()
    model_versions_count = db.query(ModelVersion).count()

    latest_run = (
        db.query(ModelTrainingRun)
        .order_by(ModelTrainingRun.trained_at.desc(), ModelTrainingRun.id.desc())
        .first()
    )

    inference_stats = _fetch_inference_stats(db)
    has_logs = len(inference_stats) > 0

    missing = MissingMonitoringCapabilities(
        reason=(
            "Live inference latency & error logs are active."
            if has_logs
            else "No inference logs recorded yet; actual-effort feedback loop is pending."
        )
    )

    return MonitoringSummaryResponse(
        registered_models_count=registered_models_count,
        training_runs_count=training_runs_count,
        model_versions_count=model_versions_count,
        latest_training_run=_to_training_run_item(latest_run) if latest_run else None,
        missing_capabilities=missing,
    )


def get_monitored_models(db: Session) -> MonitoredModelsResponse:
    models = (
        db.query(RegisteredModel)
        .order_by(RegisteredModel.model_id.asc(), RegisteredModel.id.asc())
        .all()
    )

    versions = (
        db.query(ModelVersion)
        .order_by(ModelVersion.created_at.desc(), ModelVersion.id.desc())
        .all()
    )

    runs = (
        db.query(ModelTrainingRun)
        .order_by(ModelTrainingRun.trained_at.desc(), ModelTrainingRun.id.desc())
        .all()
    )

    inference_stats = _fetch_inference_stats(db)

    versions_by_model: dict[int, list[ModelVersionSummary]] = {}
    for v in versions:
        versions_by_model.setdefault(v.registered_model_id, []).append(
            ModelVersionSummary(
                id=v.id,
                registered_model_id=v.registered_model_id,
                training_run_id=v.training_run_id,
                version=v.version,
                artifact_path=v.artifact_path,
                mae_hours=v.mae_hours,
                rmse_hours=v.rmse_hours,
                r2=v.r2,
                created_at=v.created_at,
            )
        )

    items: list[MonitoredModelItem] = []
    for m in models:
        latest_run = _match_run_to_model(m, runs)
        effective_artifact = (
            getattr(latest_run, "artifact_path", None)
            or m.artifact_path
        )
        diagnostics = _inspect_artifact(effective_artifact)
        effective_status = _compute_effective_status(m.status, latest_run)

        latest_completed_run = (
            latest_run
            if latest_run and (getattr(latest_run, "status", "") or "").strip().lower() == "completed"
            else None
        )
        effective_model_name = getattr(latest_completed_run, "model_name", None) or m.model_name
        effective_model_type = getattr(latest_completed_run, "model_type", None) or m.model_type

        item_payload: dict[str, Any] = {
            "id": m.id,
            "model_id": m.model_id,
            "model_name": effective_model_name,
            "model_type": effective_model_type,
            "version": m.version,
            "target_unit": m.target_unit,
            "status": effective_status,
            "registered_at": m.registered_at,
            "artifact_diagnostics": diagnostics,
            "versions": versions_by_model.get(m.id, []),
        }

        fields = getattr(MonitoredModelItem, "model_fields", {})
        if latest_run is not None:
            if "dataset_source" in fields:
                item_payload["dataset_source"] = getattr(latest_run, "dataset_source", None)
            if "last_trained_at" in fields:
                item_payload["last_trained_at"] = latest_run.trained_at
            if "latest_run_id" in fields:
                item_payload["latest_run_id"] = latest_run.id
            if "mae_hours" in fields:
                item_payload["mae_hours"] = latest_run.mae_hours
            if "rmse_hours" in fields:
                item_payload["rmse_hours"] = latest_run.rmse_hours
            if "r2" in fields:
                item_payload["r2"] = latest_run.r2
            if "accuracy_pct" in fields:
                item_payload["accuracy_pct"] = getattr(latest_run, "accuracy_pct", None)
            if "macro_f1" in fields:
                item_payload["macro_f1"] = getattr(latest_run, "macro_f1", None)

        model_stats = inference_stats.get(int(m.model_id or 0))
        if model_stats:
            if "avg_latency_ms" in fields:
                item_payload["avg_latency_ms"] = model_stats["avg_latency_ms"]
            if "error_rate_pct" in fields:
                item_payload["error_rate_pct"] = model_stats["error_rate_pct"]
            if "inference_count" in fields:
                item_payload["inference_count"] = model_stats["total_calls"]

        items.append(MonitoredModelItem(**item_payload))

    return MonitoredModelsResponse(
        total_models=len(items),
        items=items,
    )


def get_training_runs(db: Session) -> TrainingRunsResponse:
    runs = (
        db.query(ModelTrainingRun)
        .order_by(ModelTrainingRun.trained_at.desc(), ModelTrainingRun.id.desc())
        .all()
    )

    items = [_to_training_run_item(r) for r in runs]
    return TrainingRunsResponse(
        total_runs=len(items),
        items=items,
    )


def get_version_comparison(db: Session) -> VersionComparisonResponse:
    rows = (
        db.query(ModelVersion, RegisteredModel)
        .outerjoin(
            RegisteredModel,
            ModelVersion.registered_model_id == RegisteredModel.id,
        )
        .order_by(ModelVersion.created_at.desc(), ModelVersion.id.desc())
        .all()
    )

    items: list[VersionComparisonItem] = []
    for version_row, reg_model in rows:
        items.append(
            VersionComparisonItem(
                version_id=version_row.id,
                registered_model_id=version_row.registered_model_id,
                model_id=reg_model.model_id if reg_model else None,
                model_name=reg_model.model_name if reg_model else None,
                training_run_id=version_row.training_run_id,
                version=version_row.version,
                mae_hours=version_row.mae_hours,
                rmse_hours=version_row.rmse_hours,
                r2=version_row.r2,
                created_at=version_row.created_at,
            )
        )

    if not items:
        return VersionComparisonResponse(
            total_versions=0,
            comparison_status="no_version_records",
            message="No version records found in model_versions.",
            items=[],
        )

    return VersionComparisonResponse(
        total_versions=len(items),
        comparison_status="available",
        message="Model version metrics retrieved from database.",
        items=items,
    )
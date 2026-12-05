from pathlib import Path
import warnings
import joblib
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


def _inspect_artifact(artifact_path_str: str) -> ArtifactDiagnostics:
    artifact_path = Path(artifact_path_str)
    file_exists = artifact_path.exists() and artifact_path.is_file()

    if not file_exists:
        return ArtifactDiagnostics(
            artifact_path=artifact_path_str,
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
    model_type_in_artifact = (
        loaded_obj.get("model_type") if is_dict_artifact else None
    )
    target_unit_in_artifact = (
        loaded_obj.get("target_unit") if is_dict_artifact else None
    )
    trained_at_raw = (
        loaded_obj.get("trained_at") if is_dict_artifact else None
    )
    trained_at_in_artifact = (
        str(trained_at_raw) if trained_at_raw is not None else None
    )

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
    return TrainingRunItem(
        id=run.id,
        model_name=run.model_name,
        model_type=run.model_type,
        status=run.status,
        trained_at=run.trained_at,
        dataset_rows=run.dataset_rows,
        training_rows=run.training_rows,
        testing_rows=run.testing_rows,
        training_projects=run.training_projects,
        testing_projects=run.testing_projects,
        mae_hours=run.mae_hours,
        rmse_hours=run.rmse_hours,
        r2=run.r2,
        baseline_mae_hours=run.baseline_mae_hours,
        error_message=run.error_message,
    )


def get_monitoring_summary(db: Session) -> MonitoringSummaryResponse:
    registered_models_count = db.query(RegisteredModel).count()
    training_runs_count = db.query(ModelTrainingRun).count()
    model_versions_count = db.query(ModelVersion).count()

    latest_run = (
        db.query(ModelTrainingRun)
        .order_by(ModelTrainingRun.trained_at.desc(), ModelTrainingRun.id.desc())
        .first()
    )

    missing = MissingMonitoringCapabilities(
        reason=(
            "No prediction log table, inference latency tracker, drift detector, "
            "or actual-effort feedback loop exists in the current backend."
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
        .order_by(RegisteredModel.registered_at.desc(), RegisteredModel.id.desc())
        .all()
    )

    versions = (
        db.query(ModelVersion)
        .order_by(ModelVersion.created_at.desc(), ModelVersion.id.desc())
        .all()
    )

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
        diagnostics = _inspect_artifact(m.artifact_path)
        items.append(
            MonitoredModelItem(
                id=m.id,
                model_id=m.model_id,
                model_name=m.model_name,
                model_type=m.model_type,
                version=m.version,
                target_unit=m.target_unit,
                status=m.status,
                registered_at=m.registered_at,
                artifact_diagnostics=diagnostics,
                versions=versions_by_model.get(m.id, []),
            )
        )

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
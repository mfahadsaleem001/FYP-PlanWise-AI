from datetime import datetime
from typing import Literal

from pydantic import BaseModel

class ArtifactDiagnostics(BaseModel):
    artifact_path: str
    file_exists: bool
    loadable: bool
    is_dict_artifact: bool
    model_type_in_artifact: str | None = None
    target_unit_in_artifact: str | None = None
    trained_at_in_artifact: str | None = None
    version_warning_detected: bool = False
    diagnostics_note: str | None = None


class ModelVersionSummary(BaseModel):
    id: int
    registered_model_id: int
    training_run_id: int | None = None
    version: str
    artifact_path: str
    mae_hours: float | None = None
    rmse_hours: float | None = None
    r2: float | None = None
    created_at: datetime | None = None


class MonitoredModelItem(BaseModel):
    id: int
    model_id: str
    model_name: str
    model_type: str
    version: str
    target_unit: str | None = None
    status: str
    registered_at: datetime | None = None
    artifact_diagnostics: ArtifactDiagnostics
    versions: list[ModelVersionSummary] = []


class MonitoredModelsResponse(BaseModel):
    total_models: int
    items: list[MonitoredModelItem]


class TrainingRunItem(BaseModel):
    id: int
    model_name: str
    model_type: str
    status: str
    trained_at: datetime | None = None
    dataset_rows: int | None = None
    training_rows: int | None = None
    testing_rows: int | None = None
    training_projects: int | None = None
    testing_projects: int | None = None
    mae_hours: float | None = None
    rmse_hours: float | None = None
    r2: float | None = None
    baseline_mae_hours: float | None = None
    error_message: str | None = None


class TrainingRunsResponse(BaseModel):
    total_runs: int
    items: list[TrainingRunItem]


class VersionComparisonItem(BaseModel):
    version_id: int
    registered_model_id: int
    model_id: str | None = None
    model_name: str | None = None
    training_run_id: int | None = None
    version: str
    mae_hours: float | None = None
    rmse_hours: float | None = None
    r2: float | None = None
    created_at: datetime | None = None


class VersionComparisonResponse(BaseModel):
    total_versions: int
    comparison_status: Literal["available", "no_version_records"]
    message: str
    items: list[VersionComparisonItem]


class MissingMonitoringCapabilities(BaseModel):
    live_prediction_logging: str = "not_implemented"
    latency_tracking: str = "not_implemented"
    data_and_concept_drift: str = "not_implemented"
    production_actual_vs_predicted_feedback: str = "not_implemented"
    reason: str

class MonitoringSummaryResponse(BaseModel):
    registered_models_count: int
    training_runs_count: int
    model_versions_count: int
    latest_training_run: TrainingRunItem | None = None
    missing_capabilities: MissingMonitoringCapabilities
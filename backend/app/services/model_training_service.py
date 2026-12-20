from datetime import datetime, timezone
from typing import Any
from sqlalchemy.orm import Session

import joblib
import numpy as np
from sklearn.model_selection import GroupShuffleSplit
from app.models.model_training_run import ModelTrainingRun

from train_effort_baseline import (
    MAX_TEXT_LENGTH,
    MODEL_DIR,
    RANDOM_STATE,
    aggregate_training_data,
    build_model,
    calculate_metrics,
    load_dataset,
    prepare_text_columns,
    remove_text_overlap,
    select_best_model,
)

DEFAULT_TEST_SIZE = 0.20
MIN_TEST_SIZE = 0.05
MAX_TEST_SIZE = 0.40


def _split_projects_with_test_size(df, test_size: float):
    splitter = GroupShuffleSplit(
        n_splits=1,
        test_size=test_size,
        random_state=RANDOM_STATE,
    )
    train_indices, test_indices = next(
        splitter.split(df, groups=df["project_group"])
    )
    training_df = df.iloc[train_indices].copy()
    testing_df = df.iloc[test_indices].copy()
    training_df = remove_text_overlap(training_df, testing_df)
    return (
        training_df.reset_index(drop=True),
        testing_df.reset_index(drop=True),
    )


def run_effort_model_training(
    test_size: float = DEFAULT_TEST_SIZE,
    save_artifact: bool = True,
) -> dict[str, Any]:
    """Train effort estimation candidate using an 80/20 project-grouped split."""
    if not (MIN_TEST_SIZE <= test_size <= MAX_TEST_SIZE):
        raise ValueError(
            f"test_size must be between {MIN_TEST_SIZE} and {MAX_TEST_SIZE}."
        )

    raw_df = load_dataset()
    prepared_df = prepare_text_columns(raw_df)
    training_df, testing_df = _split_projects_with_test_size(
        prepared_df, test_size=test_size
    )

    if training_df.empty or testing_df.empty:
        raise ValueError("Training or testing split is empty after overlap filtering.")

    best_model_name, validation_df = select_best_model(training_df)
    aggregated_train = aggregate_training_data(training_df)

    if aggregated_train.empty:
        raise ValueError("Aggregated training dataset is empty.")

    final_model = build_model(best_model_name)
    final_model.fit(
        aggregated_train["model_text"],
        aggregated_train["effort_hours"],
    )

    raw_predictions = final_model.predict(testing_df["model_text"])
    predictions = np.maximum(np.asarray(raw_predictions, dtype=float), 0.0)

    model_metrics = calculate_metrics(testing_df["effort_hours"], predictions)

    median_effort = float(aggregated_train["effort_hours"].median())
    baseline_predictions = np.full(len(testing_df), median_effort, dtype=float)
    baseline_metrics = calculate_metrics(
        testing_df["effort_hours"], baseline_predictions
    )

    beats_baseline = bool(
        model_metrics["mae_hours"] < baseline_metrics["mae_hours"]
    )

    test_unique = aggregate_training_data(testing_df)
    unique_predictions = np.maximum(
        np.asarray(final_model.predict(test_unique["model_text"]), dtype=float),
        0.0,
    )
    unique_metrics = calculate_metrics(
        test_unique["effort_hours"], unique_predictions
    )

    trained_at = datetime.now(timezone.utc)
    timestamp = trained_at.strftime("%Y%m%d_%H%M%S")
    artifact_path_str: str | None = None

    if save_artifact:
        MODEL_DIR.mkdir(parents=True, exist_ok=True)
        artifact_path = MODEL_DIR / f"effort_candidate_run_{timestamp}.joblib"
        payload = {
            "model": final_model,
            "model_name": best_model_name,
            "model_type": "TF-IDF + Ridge Regression",
            "target_unit": "hours",
            "input_features": ["corpus"],
            "max_text_length": MAX_TEXT_LENGTH,
            "random_state": RANDOM_STATE,
            "test_size": float(test_size),
            "trained_at": trained_at.isoformat(),
            "training_strategy": "Median effort per normalized description",
            "evaluation_protocol": (
                "Project-wise split with exact description overlap removed"
            ),
            "dataset_rows": int(len(prepared_df)),
            "training_rows": int(len(aggregated_train)),
            "testing_rows": int(len(testing_df)),
            "training_projects": int(training_df["project_group"].nunique()),
            "testing_projects": int(testing_df["project_group"].nunique()),
            "evaluation_metrics": model_metrics,
            "unique_description_metrics": unique_metrics,
            "baseline_metrics": baseline_metrics,
            "validation_results": validation_df.to_dict(orient="records"),
            "beats_median_baseline": beats_baseline,
        }
        joblib.dump(payload, artifact_path)
        artifact_path_str = str(artifact_path)

    return {
        "model_name": best_model_name,
        "model_type": "TF-IDF + Ridge Regression",
        "target_unit": "hours",
        "test_size": float(test_size),
        "trained_at": trained_at.isoformat(),
        "dataset_rows": int(len(prepared_df)),
        "training_rows": int(len(aggregated_train)),
        "testing_rows": int(len(testing_df)),
        "training_projects": int(training_df["project_group"].nunique()),
        "testing_projects": int(testing_df["project_group"].nunique()),
        "mae_hours": model_metrics["mae_hours"],
        "rmse_hours": model_metrics["rmse_hours"],
        "r2": model_metrics["r2"],
        "baseline_mae_hours": baseline_metrics["mae_hours"],
        "baseline_rmse_hours": baseline_metrics["rmse_hours"],
        "baseline_r2": baseline_metrics["r2"],
        "unique_description_mae_hours": unique_metrics["mae_hours"],
        "beats_median_baseline": beats_baseline,
        "artifact_path": artifact_path_str,
    }
    
def save_training_run_to_db(
    db: Session,
    training_result: dict[str, Any],
) -> ModelTrainingRun:
    """Persist completed training run metrics to model_training_runs."""
    trained_at_raw = training_result.get("trained_at")
    if isinstance(trained_at_raw, str):
        trained_at = datetime.fromisoformat(trained_at_raw)
    elif isinstance(trained_at_raw, datetime):
        trained_at = trained_at_raw
    else:
        trained_at = datetime.now(timezone.utc)

    run = ModelTrainingRun(
        model_name=training_result["model_name"],
        model_type=training_result["model_type"],
        status="completed",
        trained_at=trained_at,
        dataset_rows=training_result.get("dataset_rows"),
        training_rows=training_result.get("training_rows"),
        testing_rows=training_result.get("testing_rows"),
        training_projects=training_result.get("training_projects"),
        testing_projects=training_result.get("testing_projects"),
        mae_hours=training_result.get("mae_hours"),
        rmse_hours=training_result.get("rmse_hours"),
        r2=training_result.get("r2"),
        baseline_mae_hours=training_result.get("baseline_mae_hours"),
        error_message=None,
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def save_failed_training_run_to_db(
    db: Session,
    error_message: str,
    model_name: str = "word_char_ridge",
    model_type: str = "TF-IDF + Ridge Regression",
) -> ModelTrainingRun:
    """Persist failed training run status for auditability."""
    run = ModelTrainingRun(
        model_name=model_name,
        model_type=model_type,
        status="failed",
        trained_at=datetime.now(timezone.utc),
        error_message=error_message[:2000],
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def create_training_run(db: Session, model_name: str, model_type: str) -> ModelTrainingRun:
    """Create a durable queued run before work starts in a background task."""
    run = ModelTrainingRun(
        model_name=model_name,
        model_type=model_type,
        status="queued",
        trained_at=datetime.now(timezone.utc),
    )
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def complete_training_run(db: Session, run_id: int, result: dict[str, Any]) -> ModelTrainingRun:
    """Update a queued run with metrics from successful training."""
    run = db.get(ModelTrainingRun, run_id)
    if run is None:
        raise ValueError(f"Training run {run_id} was not found.")
    run.model_name = result["model_name"]
    run.model_type = result["model_type"]
    run.status = "completed"
    run.trained_at = datetime.fromisoformat(result["trained_at"])
    for field in (
        "dataset_rows", "training_rows", "testing_rows", "training_projects",
        "testing_projects", "mae_hours", "rmse_hours", "r2", "baseline_mae_hours",
    ):
        setattr(run, field, result.get(field))
    run.error_message = None
    db.commit()
    db.refresh(run)
    return run


def fail_training_run(db: Session, run_id: int, error_message: str) -> None:
    run = db.get(ModelTrainingRun, run_id)
    if run is not None:
        run.status = "failed"
        run.error_message = error_message[:2000]
        db.commit()

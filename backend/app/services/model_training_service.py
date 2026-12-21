from datetime import datetime, timezone
from pathlib import Path
import sqlite3
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.model_selection import GroupShuffleSplit
from sqlalchemy.orm import Session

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


def _canon_col(name: Any) -> str:
    return " ".join(str(name).strip().lower().replace("_", " ").split())


def _split_projects_with_test_size(df: pd.DataFrame, test_size: float):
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


def _normalize_effort_frame(df: pd.DataFrame, source_label: str) -> pd.DataFrame:
    """Normalize uploaded CSV/SQLite frames so prepare_text_columns always gets valid columns."""
    frame = df.copy()
    normalized_map = {_canon_col(col): col for col in frame.columns}

    def pick(*names: str) -> str | None:
        for name in names:
            key = _canon_col(name)
            if key in normalized_map:
                return normalized_map[key]
        return None

    # 1. Text / corpus column
    corpus_col = pick("corpus", "text", "body", "content")
    summary_col = pick("summary", "title", "subject")
    desc_col = pick("description", "desc", "details")

    if corpus_col is not None:
        frame["corpus"] = frame[corpus_col].fillna("").astype(str).str.strip()
    elif summary_col is not None and desc_col is not None:
        summary_series = frame[summary_col].fillna("").astype(str).str.strip()
        desc_series = frame[desc_col].fillna("").astype(str).str.strip()
        frame["corpus"] = (summary_series + " " + desc_series).str.strip()
    else:
        fallback_col = desc_col or summary_col
        if fallback_col is None:
            available = ", ".join(str(c) for c in frame.columns[:12])
            raise ValueError(
                f"Dataset '{source_label}' mein text column (corpus/description/summary/text) nahi mila. "
                f"Available columns: {available}"
            )
        frame["corpus"] = frame[fallback_col].fillna("").astype(str).str.strip()

    # 2. ID column
    id_col = pick("id", "issue_key", "key", "task_id")
    if id_col is not None:
        frame["id"] = frame[id_col].fillna("").astype(str).str.strip()
    else:
        frame["id"] = [f"UPLOAD-{i + 1}" for i in range(len(frame))]

    # 3. Effort columns (seconds vs hours, including raw JOSSE JIRA columns)
    actual_col = pick(
        "actual_effort",
        "effort_seconds",
        "time_spent_seconds",
        "time spent",
        "σ time spent",
        "sum time spent",
    )
    hours_col = pick("effort_hours", "hours", "actual_hours")
    level_col = pick("custom field (level of effort)")

    if actual_col is not None:
        actual_sec = pd.to_numeric(frame[actual_col], errors="coerce")
        frame["actual_effort"] = actual_sec
        if "effort_hours" not in frame.columns:
            frame["effort_hours"] = actual_sec / 3600.0
    elif hours_col is not None:
        effort_hr = pd.to_numeric(frame[hours_col], errors="coerce")
        frame["effort_hours"] = effort_hr
        frame["actual_effort"] = effort_hr * 3600.0
    elif level_col is not None:
        level_num = pd.to_numeric(frame[level_col], errors="coerce")
        frame["effort_hours"] = level_num
        frame["actual_effort"] = level_num * 3600.0
    else:
        available = ", ".join(str(c) for c in frame.columns[:12])
        raise ValueError(
            f"Dataset '{source_label}' mein effort column (actual_effort/Time Spent/effort_hours) nahi mila. "
            f"Available columns: {available}"
        )

    # 4. Optional project_group column
    group_col = pick("project_group", "project_key", "project", "repo")
    if group_col is not None and "project_group" not in frame.columns:
        groups = frame[group_col].fillna("").astype(str).str.strip()
        frame["project_group"] = groups.where(groups != "", "uploaded_project")
    elif "project_group" not in frame.columns:
        frame["project_group"] = "uploaded_project"

    frame = frame[(frame["corpus"] != "") & (frame["actual_effort"] > 0)].copy()
    if frame.empty:
        raise ValueError(
            f"Dataset '{source_label}' mein valid text aur positive effort rows nahi mile."
        )

    return frame.reset_index(drop=True)


def _load_dataset_from_path(dataset_path: Path | str | None) -> tuple[pd.DataFrame, str]:
    if dataset_path is None:
        return load_dataset(), "default_dataset"

    path = Path(dataset_path)
    if not path.exists():
        raise FileNotFoundError(f"Uploaded dataset file not found: {path}")

    suffix = path.suffix.lower()
    if suffix == ".csv":
        df = pd.read_csv(path)
        if df.empty:
            raise ValueError("Uploaded CSV dataset empty hai.")
        return _normalize_effort_frame(df, path.name), path.name

    if suffix in {".sqlite", ".db"}:
        conn = sqlite3.connect(str(path))
        try:
            tables = [
                row[0]
                for row in conn.execute(
                    "SELECT name FROM sqlite_master "
                    "WHERE type='table' AND name NOT LIKE 'sqlite_%'"
                ).fetchall()
            ]
            if not tables:
                raise ValueError("Uploaded SQLite file mein koi table nahi mila.")

            preferred = next(
                (t for t in tables if any(k in t.lower() for k in ("effort", "task", "issue", "jira", "case"))),
                tables[0],
            )
            df = pd.read_sql_query(f'SELECT * FROM "{preferred}"', conn)
            if df.empty:
                raise ValueError(f"Table '{preferred}' empty hai.")
            return _normalize_effort_frame(df, f"{path.name}:{preferred}"), path.name
        finally:
            conn.close()

    raise ValueError(f"Unsupported dataset format '{suffix}'. Use .csv, .sqlite, or .db.")


def _set_dataset_source_if_supported(run: ModelTrainingRun, source: str | None) -> None:
    if source and hasattr(run, "dataset_source"):
        setattr(run, "dataset_source", source)


def run_effort_model_training(
    test_size: float = DEFAULT_TEST_SIZE,
    save_artifact: bool = True,
    dataset_path: Path | str | None = None,
    dataset_source: str | None = None,
) -> dict[str, Any]:
    """Train effort estimation candidate using a project-grouped split (default or uploaded dataset)."""
    if not (MIN_TEST_SIZE <= test_size <= MAX_TEST_SIZE):
        raise ValueError(
            f"test_size must be between {MIN_TEST_SIZE} and {MAX_TEST_SIZE}."
        )

    raw_df, resolved_source = _load_dataset_from_path(dataset_path)
    source_label = dataset_source or resolved_source

    prepared_df = prepare_text_columns(raw_df)
    if "project_group" not in prepared_df.columns:
        prepared_df["project_group"] = "uploaded_project"

    if prepared_df["project_group"].nunique() < 2:
        if len(prepared_df) < 10:
            raise ValueError(
                "Single-project dataset mein training/testing split ke liye kam az kam 10 valid rows chahiye."
            )
        split_idx = max(1, int(len(prepared_df) * (1.0 - test_size)))
        shuffled = prepared_df.sample(frac=1.0, random_state=RANDOM_STATE).reset_index(drop=True)
        training_df = shuffled.iloc[:split_idx].copy()
        testing_df = shuffled.iloc[split_idx:].copy()
        training_df = remove_text_overlap(training_df, testing_df).reset_index(drop=True)
        testing_df = testing_df.reset_index(drop=True)
    else:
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
            "dataset_source": source_label,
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
        "dataset_source": source_label,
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
    _set_dataset_source_if_supported(run, training_result.get("dataset_source"))
    db.add(run)
    db.commit()
    db.refresh(run)
    return run


def save_failed_training_run_to_db(
    db: Session,
    error_message: str,
    model_name: str = "word_char_ridge",
    model_type: str = "TF-IDF + Ridge Regression",
    dataset_source: str | None = None,
) -> ModelTrainingRun:
    """Persist failed training run status for auditability."""
    run = ModelTrainingRun(
        model_name=model_name,
        model_type=model_type,
        status="failed",
        trained_at=datetime.now(timezone.utc),
        error_message=error_message[:2000],
    )
    _set_dataset_source_if_supported(run, dataset_source)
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
    _set_dataset_source_if_supported(run, result.get("dataset_source"))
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
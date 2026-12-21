from __future__ import annotations

import hashlib
import sqlite3
from datetime import datetime, timezone
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
from sklearn.linear_model import LogisticRegression, Ridge
from sklearn.metrics import (
    accuracy_score,
    f1_score,
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import GroupShuffleSplit

from app.models.model_training_run import ModelTrainingRun

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent
DATASET_CANDIDATES = (
    BACKEND_DIR / "datasets/josse_extracted/josse/JOSSE_18092020.sqlite3",
    BACKEND_DIR / "datasets/josse_original/josse/JOSSE_18092020.sqlite3",
    PROJECT_ROOT / "backend/datasets/josse_extracted/josse/JOSSE_18092020.sqlite3",
    PROJECT_ROOT / "backend/datasets/josse_original/josse/JOSSE_18092020.sqlite3",
)
EMBEDDING_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
SCOPE_LABELS = ("small", "medium", "large")

LABEL_ALIASES: dict[str, str] = {
    "small": "small",
    "low": "small",
    "minor": "small",
    "easy": "small",
    "1": "small",
    "medium": "medium",
    "med": "medium",
    "moderate": "medium",
    "2": "medium",
    "large": "large",
    "high": "large",
    "major": "large",
    "critical": "large",
    "hard": "large",
    "3": "large",
}


def _dataset_provenance(path: Path, original_filename: str | None = None) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as dataset_file:
        for chunk in iter(lambda: dataset_file.read(1024 * 1024), b""):
            digest.update(chunk)
    label = original_filename or path.name
    return f"{label} ({path}) (sha256:{digest.hexdigest()})"


def _normalize_scope_value(val: Any) -> str | None:
    if val is None or (isinstance(val, float) and np.isnan(val)):
        return None
    cleaned = str(val).strip().lower()
    if not cleaned or cleaned in {"nan", "none", "null"}:
        return None
    return LABEL_ALIASES.get(cleaned)


def _normalize_loaded_frame(frame: pd.DataFrame, source_label: str) -> pd.DataFrame:
    cols = {c.lower().strip(): c for c in frame.columns}

    id_col = cols.get("id") or cols.get("issue_key") or cols.get("task_id")
    corpus_col = (
        cols.get("corpus")
        or cols.get("description")
        or cols.get("summary")
        or cols.get("text")
    )
    effort_sec_col = cols.get("actual_effort")
    effort_hr_col = (
        cols.get("effort_hours")
        or cols.get("hours")
        or cols.get("actual_hours")
    )
    scope_col = (
        cols.get("scope_label")
        or cols.get("scope")
        or cols.get("complexity")
        or cols.get("label")
    )

    if corpus_col is None:
        raise ValueError(
            f"Dataset '{source_label}' mein text column (corpus/description/summary/text) nahi mila."
        )

    out = pd.DataFrame()
    out["corpus"] = frame[corpus_col].astype(str).str.strip()

    if id_col is not None:
        out["id"] = frame[id_col].astype(str).str.strip()
    else:
        out["id"] = [f"UPLOAD-{i + 1}" for i in range(len(frame))]

    if effort_sec_col is not None:
        sec_vals = pd.to_numeric(frame[effort_sec_col], errors="coerce")
        out["effort_hours"] = sec_vals.astype(float) / 3600.0
    elif effort_hr_col is not None:
        out["effort_hours"] = pd.to_numeric(frame[effort_hr_col], errors="coerce").astype(float)
    else:
        out["effort_hours"] = np.nan

    out = out[out["corpus"] != ""].copy()
    if out.empty:
        raise ValueError(f"Dataset '{source_label}' contains no usable text rows.")

    if "project_group" in frame.columns:
        out["project_group"] = frame.loc[out.index, "project_group"].astype(str).str.strip()
    else:
        out["project_group"] = out["id"].astype(str).str.split("-", n=1).str[0]

    # Agar project_group sirf 1 unique value hai to GroupShuffleSplit ke liye balanced groups
    if out["project_group"].nunique() < 2 and len(out) >= 6:
        out["project_group"] = [f"grp_{i % 10}" for i in range(len(out))]

    derived_scope = np.select(
        [out["effort_hours"] <= 5, out["effort_hours"] <= 12],
        ["small", "medium"],
        default="large",
    )

    if scope_col is not None:
        mapped = frame.loc[out.index, scope_col].map(_normalize_scope_value)
        out["scope_label"] = [
            m if m is not None else d
            for m, d in zip(mapped.tolist(), derived_scope.tolist())
        ]
    else:
        out["scope_label"] = derived_scope

    return out.reset_index(drop=True)


def _load_josse_dataset(
    dataset_path: Path | str | None = None,
) -> tuple[pd.DataFrame, Path]:
    if dataset_path is not None:
        resolved = Path(dataset_path).resolve()
        if not resolved.is_file():
            raise FileNotFoundError(f"Uploaded dataset file not found: {resolved}")

        suffix = resolved.suffix.lower()
        if suffix == ".csv":
            raw = pd.read_csv(resolved)
            frame = _normalize_loaded_frame(raw, resolved.name)
            return frame, resolved

        if suffix in {".sqlite", ".db", ".sqlite3"}:
            with sqlite3.connect(f"file:{resolved.as_posix()}?mode=ro", uri=True) as connection:
                tables = [
                    row[0]
                    for row in connection.execute(
                        "SELECT name FROM sqlite_master "
                        "WHERE type='table' AND name NOT LIKE 'sqlite_%'"
                    ).fetchall()
                ]
                if not tables:
                    raise ValueError(f"SQLite dataset contains no tables: {resolved}")

                if "case" in tables:
                    raw = pd.read_sql_query('SELECT * FROM "case"', connection)
                else:
                    preferred = next(
                        (t for t in tables if any(k in t.lower() for k in ("effort", "task", "issue"))),
                        tables[0],
                    )
                    raw = pd.read_sql_query(f'SELECT * FROM "{preferred}"', connection)

            frame = _normalize_loaded_frame(raw, resolved.name)
            return frame, resolved

        raise ValueError(f"Unsupported dataset format '{suffix}'. Use .csv, .sqlite, or .db.")

    default_path = next((path for path in DATASET_CANDIDATES if path.is_file()), None)
    if default_path is None:
        raise FileNotFoundError(
            "JOSSE SQLite dataset not found. Expected datasets/josse_extracted/josse/JOSSE_18092020.sqlite3 or its original-dataset equivalent."
        )
    with sqlite3.connect(f"file:{default_path.resolve().as_posix()}?mode=ro", uri=True) as connection:
        frame = pd.read_sql_query(
            '''SELECT id, corpus, actual_effort FROM "case"
               WHERE corpus IS NOT NULL AND TRIM(corpus) != ''
                 AND actual_effort IS NOT NULL AND actual_effort > 0''',
            connection,
        )
    frame["corpus"] = frame["corpus"].astype(str).str.strip()
    frame["actual_effort"] = pd.to_numeric(frame["actual_effort"], errors="coerce")
    frame = frame.dropna(subset=["id", "corpus", "actual_effort"])
    frame = frame[(frame["corpus"] != "") & (frame["actual_effort"] > 0)].copy()
    if frame.empty:
        raise ValueError(f"JOSSE dataset contains no usable labeled rows: {default_path}")
    frame["project_group"] = frame["id"].astype(str).str.split("-", n=1).str[0]
    frame["effort_hours"] = frame["actual_effort"].astype(float) / 3600.0
    frame["scope_label"] = np.select(
        [frame["effort_hours"] <= 5, frame["effort_hours"] <= 12],
        ["small", "medium"],
        default="large",
    )
    return frame.reset_index(drop=True), default_path.resolve()


def _grouped_split(frame: pd.DataFrame, test_size: float, require_all_scopes: bool = False):
    if frame["project_group"].nunique() < 2:
        raise ValueError("Dataset needs at least two project groups for held-out evaluation.")

    splitter = GroupShuffleSplit(n_splits=10, test_size=test_size, random_state=42)
    best_split = None

    for train_idx, test_idx in splitter.split(frame, groups=frame["project_group"]):
        train = frame.iloc[train_idx].copy()
        test = frame.iloc[test_idx].copy()
        train_text = set(train["corpus"].str.casefold())
        filtered_test = test[~test["corpus"].str.casefold().isin(train_text)].copy()
        if not train.empty and not filtered_test.empty:
            test = filtered_test
        if train.empty or test.empty:
            continue
        best_split = (train.reset_index(drop=True), test.reset_index(drop=True))
        if not require_all_scopes:
            break
        present_scopes = set(train["scope_label"].unique())
        if all(lbl in present_scopes for lbl in SCOPE_LABELS):
            break

    if best_split is None:
        raise ValueError("Grouped split left an empty training or evaluation set.")
    return best_split


@lru_cache(maxsize=1)
def _get_embedder():
    from sentence_transformers import SentenceTransformer

    return SentenceTransformer(EMBEDDING_MODEL)


def _embed(texts: list[str]) -> np.ndarray:
    embedder = _get_embedder()
    vectors = embedder.encode(
        texts,
        batch_size=64,
        show_progress_bar=False,
        normalize_embeddings=False,
        convert_to_numpy=True,
    )
    return np.asarray(vectors, dtype=np.float32)


def train_semantic_effort(
    test_size: float = 0.2,
    dataset_path: Path | str | None = None,
    original_filename: str | None = None,
) -> dict[str, Any]:
    frame, resolved_path = _load_josse_dataset(dataset_path)
    frame = frame.dropna(subset=["effort_hours"]).copy()
    frame = frame[frame["effort_hours"] > 0].reset_index(drop=True)
    if frame.empty:
        raise ValueError("Semantic effort training requires positive effort_hours / actual_effort values.")

    dataset_source = _dataset_provenance(resolved_path, original_filename)
    train, test = _grouped_split(frame, test_size, require_all_scopes=False)
    x_train = _embed(train["corpus"].tolist())
    x_test = _embed(test["corpus"].tolist())
    y_train = train["effort_hours"].to_numpy(dtype=float)
    y_test = test["effort_hours"].to_numpy(dtype=float)

    model = Ridge(alpha=1.0)
    model.fit(x_train, y_train)
    predictions = np.maximum(model.predict(x_test), 0.0)
    metrics = {
        "mae_hours": float(mean_absolute_error(y_test, predictions)),
        "rmse_hours": float(np.sqrt(mean_squared_error(y_test, predictions))),
        "r2": float(r2_score(y_test, predictions)),
    }
    artifact_path = BACKEND_DIR / "models" / "semantic_effort_minilm_ridge.joblib"
    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = artifact_path.with_suffix(".joblib.tmp")
    joblib.dump(
        {
            "embedder_name": EMBEDDING_MODEL,
            "model": model,
            "target_unit": "hours",
            "dataset_source": dataset_source,
            "evaluation_protocol": "Project-prefix grouped split with text-overlap check",
            "dataset_rows": int(len(frame)),
            "training_rows": int(len(train)),
            "testing_rows": int(len(test)),
            "training_projects": int(train["project_group"].nunique()),
            "testing_projects": int(test["project_group"].nunique()),
            "evaluation_metrics": metrics,
        },
        temp_path,
    )
    temp_path.replace(artifact_path)
    return {
        "model_name": "semantic_effort_minilm_ridge",
        "model_type": "MiniLM + Ridge Regression",
        "trained_at": datetime.now(timezone.utc),
        "dataset_source": dataset_source,
        "dataset_rows": int(len(frame)),
        "training_rows": int(len(train)),
        "testing_rows": int(len(test)),
        "training_projects": int(train["project_group"].nunique()),
        "testing_projects": int(test["project_group"].nunique()),
        "artifact_path": str(artifact_path),
        **metrics,
    }


def train_scope_classifier(
    test_size: float = 0.2,
    dataset_path: Path | str | None = None,
    original_filename: str | None = None,
) -> dict[str, Any]:
    frame, resolved_path = _load_josse_dataset(dataset_path)
    dataset_source = _dataset_provenance(resolved_path, original_filename)
    train, test = _grouped_split(frame, test_size, require_all_scopes=True)
    x_train = _embed(train["corpus"].tolist())
    x_test = _embed(test["corpus"].tolist())
    y_train = train["scope_label"].to_numpy()
    y_test = test["scope_label"].to_numpy()

    train_parts = []
    label_parts = []
    rng = np.random.default_rng(42)
    counts = pd.Series(y_train).value_counts()
    target_count = int(counts.max())
    for label in SCOPE_LABELS:
        indices = np.flatnonzero(y_train == label)
        if not len(indices):
            raise ValueError(f"Training split has no '{label}' scope examples.")
        selected = rng.choice(indices, size=target_count, replace=len(indices) < target_count)
        train_parts.append(x_train[selected])
        label_parts.append(y_train[selected])

    classifier = LogisticRegression(max_iter=1000, random_state=42)
    classifier.fit(np.vstack(train_parts), np.concatenate(label_parts))
    predictions = classifier.predict(x_test)
    metrics = {
        "accuracy_pct": float(accuracy_score(y_test, predictions) * 100),
        "macro_f1": float(
            f1_score(
                y_test,
                predictions,
                labels=list(SCOPE_LABELS),
                average="macro",
                zero_division=0,
            )
        ),
    }
    artifact_path = BACKEND_DIR / "models" / "task_scope_minilm_logreg.joblib"
    artifact_path.parent.mkdir(parents=True, exist_ok=True)
    temp_path = artifact_path.with_suffix(".joblib.tmp")
    joblib.dump(
        {
            "embedder_name": EMBEDDING_MODEL,
            "classifier": classifier,
            "labels": list(SCOPE_LABELS),
            "thresholds_hours": {"small_max": 5.0, "medium_max": 12.0},
            "dataset_source": dataset_source,
            "evaluation_protocol": "Project-prefix grouped split with text-overlap check",
            "dataset_rows": int(len(frame)),
            "training_rows": int(len(train)),
            "testing_rows": int(len(test)),
            "training_projects": int(train["project_group"].nunique()),
            "testing_projects": int(test["project_group"].nunique()),
            "evaluation_metrics": metrics,
        },
        temp_path,
    )
    temp_path.replace(artifact_path)
    return {
        "model_name": "task_scope_minilm_logreg",
        "model_type": "MiniLM + Logistic Regression",
        "trained_at": datetime.now(timezone.utc),
        "dataset_source": dataset_source,
        "dataset_rows": int(len(frame)),
        "training_rows": int(len(train)),
        "testing_rows": int(len(test)),
        "training_projects": int(train["project_group"].nunique()),
        "testing_projects": int(test["project_group"].nunique()),
        "artifact_path": str(artifact_path),
        **metrics,
    }


def complete_josse_run(db, run_id: int, result: dict[str, Any]) -> ModelTrainingRun:
    run = db.get(ModelTrainingRun, run_id)
    if run is None:
        raise ValueError(f"Training run {run_id} was not found.")
    run.model_name = result["model_name"]
    run.model_type = result["model_type"]
    run.status = "completed"
    run.trained_at = result["trained_at"]
    for field in (
        "dataset_rows",
        "training_rows",
        "testing_rows",
        "training_projects",
        "testing_projects",
        "mae_hours",
        "rmse_hours",
        "r2",
        "accuracy_pct",
        "macro_f1",
        "dataset_source",
        "artifact_path",
    ):
        setattr(run, field, result.get(field))
    run.error_message = None
    db.commit()
    db.refresh(run)
    return run
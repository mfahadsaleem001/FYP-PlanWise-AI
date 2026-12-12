import sqlite3
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sentence_transformers import SentenceTransformer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import classification_report, confusion_matrix, f1_score
from sklearn.model_selection import GroupShuffleSplit

BASE_DIR = Path(__file__).resolve().parents[1]  # .../backend
PROJECT_ROOT = BASE_DIR.parent  # .../Final Year Project

CANDIDATE_DBS = [
    BASE_DIR / "datasets/josse_extracted/josse/JOSSE_18092020.sqlite3",
    BASE_DIR / "datasets/josse_original/josse/JOSSE_18092020.sqlite3",
    PROJECT_ROOT / "backend/datasets/josse_extracted/josse/JOSSE_18092020.sqlite3",
    PROJECT_ROOT / "backend/datasets/josse_original/josse/JOSSE_18092020.sqlite3",
]

DB_PATH = next((p for p in CANDIDATE_DBS if p.exists()), None)
if DB_PATH is None:
    raise FileNotFoundError(
        f"JOSSE sqlite3 file nahi mili. Checked: {[str(p) for p in CANDIDATE_DBS]}"
    )

OUT_PATH = BASE_DIR / "models/task_scope_minilm_logreg.joblib"
MODEL_NAME = "sentence-transformers/all-MiniLM-L6-v2"


def bucket_effort(seconds: float) -> str:
    hours = seconds / 3600.0
    if hours <= 5.0:
        return "small"
    if hours <= 12.0:
        return "medium"
    return "large"


def main() -> None:
    with sqlite3.connect(DB_PATH) as conn:
        df = pd.read_sql_query(
            """
            SELECT *
            FROM "case"
            WHERE corpus IS NOT NULL
              AND TRIM(corpus) != ''
              AND actual_effort IS NOT NULL
              AND actual_effort > 0
            """,
            conn,
        )

    df["corpus"] = df["corpus"].astype(str).str.strip()
    df["scope_label"] = df["actual_effort"].astype(float).apply(bucket_effort)

    group_col = "project_id" if "project_id" in df.columns else "project"
    groups = (
        df[group_col].astype(str)
        if group_col in df.columns
        else pd.Series(df.index.astype(str))
    )

    splitter = GroupShuffleSplit(n_splits=1, test_size=0.2, random_state=42)
    train_idx, test_idx = next(splitter.split(df, df["scope_label"], groups=groups))

    train_df = df.iloc[train_idx].reset_index(drop=True)
    test_df = df.iloc[test_idx].reset_index(drop=True)

    labels = ["small", "medium", "large"]

    embedder = SentenceTransformer(MODEL_NAME)
    X_train = embedder.encode(
        train_df["corpus"].tolist(),
        batch_size=64,
        show_progress_bar=True,
        normalize_embeddings=True,
    )
    X_test = embedder.encode(
        test_df["corpus"].tolist(),
        batch_size=64,
        show_progress_bar=True,
        normalize_embeddings=True,
    )

    # Balance training data (X_train, y_train) up to the largest class count; keep test set untouched
    train_labels = train_df["scope_label"].to_numpy()
    target_n = int(pd.Series(train_labels).value_counts().max())
    rng = np.random.default_rng(42)

    X_bal_parts = []
    y_bal_parts = []
    for lbl in labels:
        idx = np.where(train_labels == lbl)[0]
        if len(idx) < target_n:
            chosen = rng.choice(idx, size=target_n, replace=True)
        else:
            chosen = idx
        X_bal_parts.append(X_train[chosen])
        y_bal_parts.append(train_labels[chosen])

    X_train_bal = np.vstack(X_bal_parts)
    y_train_bal = np.concatenate(y_bal_parts)

    clf = LogisticRegression(class_weight=None, max_iter=1000, random_state=42)
    clf.fit(X_train_bal, y_train_bal)

    preds = clf.predict(X_test)
    macro_f1 = f1_score(test_df["scope_label"], preds, average="macro")

    print("Original train distribution:\n", train_df["scope_label"].value_counts())
    print("\nBalanced train distribution:\n", pd.Series(y_train_bal).value_counts())
    print("\nTest Macro F1:", round(float(macro_f1), 4))
    print(
        "\nClassification Report:\n",
        classification_report(test_df["scope_label"], preds, labels=labels, digits=4),
    )
    print(
        "Confusion Matrix (rows=true, cols=pred):\n",
        confusion_matrix(test_df["scope_label"], preds, labels=labels),
    )

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(
        {
            "embedding_model_name": MODEL_NAME,
            "classifier": clf,
            "labels": labels,
            "thresholds_hours": {"small_max": 5.0, "medium_max": 12.0},
            "balanced_train_count_per_class": target_n,
            "test_macro_f1": float(macro_f1),
        },
        OUT_PATH,
    )
    print(f"\nSaved artifact to {OUT_PATH}")


if __name__ == "__main__":
    main()
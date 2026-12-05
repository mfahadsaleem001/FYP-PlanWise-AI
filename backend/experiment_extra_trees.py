import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from sklearn.ensemble import ExtraTreesRegressor
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupShuffleSplit
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)


# ============================================================
# 1. CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

DATABASE_PATH = (
    BASE_DIR / "datasets" / "josse_original"
    / "josse" / "JOSSE_18092020.sqlite3"
)

REPORT_DIR = BASE_DIR / "reports" / "extra_trees_experiment"

RANDOM_STATE = 42
VALIDATION_RANDOM_STATE = 43

TEST_SIZE = 0.20
VALIDATION_SIZE = 0.20

MAX_TEXT_LENGTH = 20000

RIDGE_ALPHA = 10.0

EXTRA_TREES_CONFIG = {
    "n_estimators": 200,
    "max_depth": 30,
    "min_samples_leaf": 2,
    "max_features": "sqrt",
    "random_state": 42,
    "n_jobs": -1,
    "criterion": "squared_error",
}

EFFORT_THRESHOLDS = [20, 100]


# ============================================================
# 2. READ-ONLY DATABASE
# ============================================================

def get_connection():

    if not DATABASE_PATH.exists():
        raise FileNotFoundError(
            f"Dataset not found: {DATABASE_PATH}"
        )

    return sqlite3.connect(
        f"file:{DATABASE_PATH.resolve().as_posix()}?mode=ro",
        uri=True,
    )


# ============================================================
# 3. DATA LOADING
# ============================================================

def normalize_text(value):

    if pd.isna(value):
        return ""

    return " ".join(str(value).lower().split())


def load_data(connection):

    query = """
        SELECT
            id,
            corpus,
            actual_effort
        FROM "case"
    """

    df = pd.read_sql_query(query, connection)

    df["id"] = df["id"].astype(str)

    df["actual_effort"] = pd.to_numeric(
        df["actual_effort"],
        errors="coerce",
    )

    df["corpus"] = df["corpus"].fillna("").astype(str)

    df = df.dropna(subset=["actual_effort"]).copy()

    df = df[df["actual_effort"] >= 0].copy()

    df["normalized_text"] = df["corpus"].apply(
        normalize_text
    )

    df = df[
        df["normalized_text"].str.len() > 0
    ].copy()

    df["model_text"] = df["corpus"].str.slice(
        0, MAX_TEXT_LENGTH
    )

    # Original dataset stores effort in seconds.
    df["effort_hours"] = df["actual_effort"] / 3600.0

    df["project_key"] = (
        df["id"]
        .str.extract(r"^([A-Za-z][A-Za-z0-9_]*)-")[0]
        .fillna("UNKNOWN")
        .str.upper()
    )

    return df.reset_index(drop=True)


# ============================================================
# 4. LEAKAGE-SAFE SPLITTING
# ============================================================

def purge_text_overlap(train_df, evaluation_df):

    evaluation_texts = set(
        evaluation_df["normalized_text"]
    )

    before = len(train_df)

    train_df = train_df[
        ~train_df["normalized_text"].isin(evaluation_texts)
    ].copy()

    return train_df.reset_index(drop=True), before - len(train_df)


def create_outer_split(df):

    splitter = GroupShuffleSplit(
        n_splits=1,
        test_size=TEST_SIZE,
        random_state=RANDOM_STATE,
    )

    train_indices, test_indices = next(
        splitter.split(df, groups=df["project_key"])
    )

    train_df = df.iloc[train_indices].copy()
    test_df = df.iloc[test_indices].copy()

    train_df, removed = purge_text_overlap(
        train_df, test_df
    )

    return (
        train_df.reset_index(drop=True),
        test_df.reset_index(drop=True),
        removed,
    )


def create_validation_split(train_df):

    splitter = GroupShuffleSplit(
        n_splits=1,
        test_size=VALIDATION_SIZE,
        random_state=VALIDATION_RANDOM_STATE,
    )

    train_indices, validation_indices = next(
        splitter.split(
            train_df,
            groups=train_df["project_key"],
        )
    )

    inner_train = train_df.iloc[train_indices].copy()
    validation_df = train_df.iloc[validation_indices].copy()

    inner_train, removed = purge_text_overlap(
        inner_train, validation_df
    )

    return (
        inner_train.reset_index(drop=True),
        validation_df.reset_index(drop=True),
        removed,
    )


# ============================================================
# 5. SAME WORD + CHARACTER TF-IDF FEATURES
# ============================================================

def build_vectorizer():

    word_vectorizer = TfidfVectorizer(
        analyzer="word",
        ngram_range=(1, 2),
        min_df=2,
        max_df=0.98,
        max_features=50000,
        stop_words="english",
        sublinear_tf=True,
    )

    char_vectorizer = TfidfVectorizer(
        analyzer="char_wb",
        ngram_range=(3, 5),
        min_df=2,
        max_features=30000,
        sublinear_tf=True,
    )

    return FeatureUnion([
        ("word", word_vectorizer),
        ("char", char_vectorizer),
    ])


# ============================================================
# 6. METRICS
# ============================================================

def calculate_metrics(actual, predicted, model_name):

    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    absolute_errors = np.abs(actual - predicted)

    relative_errors = np.divide(
        absolute_errors,
        actual,
        out=np.where(
            absolute_errors == 0,
            0.0,
            np.inf,
        ),
        where=actual != 0,
    ) * 100

    result = {
        "model": model_name,
        "records": len(actual),

        "MAE_hours": mean_absolute_error(
            actual, predicted
        ),

        "RMSE_hours": np.sqrt(
            mean_squared_error(actual, predicted)
        ),

        "R2": r2_score(actual, predicted),

        "within_20_percent": (
            np.mean(relative_errors <= 20) * 100
        ),

        "within_50_percent": (
            np.mean(relative_errors <= 50) * 100
        ),

        "within_100_percent": (
            np.mean(relative_errors <= 100) * 100
        ),
    }

    for threshold in EFFORT_THRESHOLDS:

        mask = actual >= threshold

        result[f"records_actual_{threshold}h_plus"] = int(
            mask.sum()
        )

        result[f"MAE_actual_{threshold}h_plus"] = (
            mean_absolute_error(
                actual[mask],
                predicted[mask],
            )
            if mask.any()
            else np.nan
        )

    return result


# ============================================================
# 7. MAIN EXPERIMENT
# ============================================================

def main():

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    timestamp = datetime.now(
        timezone.utc
    ).strftime("%Y%m%d_%H%M%S")

    print("=" * 75)
    print("RIDGE VS EXTRA TREES EXPERIMENT")
    print("=" * 75)

    print("\nDataset:", DATABASE_PATH)
    print("Reports:", REPORT_DIR)

    connection = get_connection()

    try:
        df = load_data(connection)
    finally:
        connection.close()

    print("\nValid records:", len(df))
    print("Unique projects:", df["project_key"].nunique())

    # Outer test split is isolated and NOT used here.
    outer_train, test_df, outer_removed = create_outer_split(df)

    inner_train, validation_df, validation_removed = (
        create_validation_split(outer_train)
    )

    print("\n" + "=" * 75)
    print("DATA SPLIT")
    print("=" * 75)

    print("Outer training records:", len(outer_train))
    print("Final test records (reserved):", len(test_df))
    print("Outer overlap rows removed:", outer_removed)

    print("Inner training records:", len(inner_train))
    print("Validation records:", len(validation_df))
    print("Validation overlap rows removed:", validation_removed)

    print(
        "Inner training projects:",
        inner_train["project_key"].nunique(),
    )

    print(
        "Validation projects:",
        validation_df["project_key"].nunique(),
    )

    if (
        set(inner_train["normalized_text"])
        & set(validation_df["normalized_text"])
    ):
        raise RuntimeError(
            "Train/validation text leakage detected."
        )

    if (
        set(outer_train["normalized_text"])
        & set(test_df["normalized_text"])
    ):
        raise RuntimeError(
            "Train/test text leakage detected."
        )

    # Fit TF-IDF ONLY on training descriptions.
    vectorizer = build_vectorizer()

    print("\nFitting TF-IDF features...")

    X_train = vectorizer.fit_transform(
        inner_train["model_text"].tolist()
    )

    X_validation = vectorizer.transform(
        validation_df["model_text"].tolist()
    )

    y_train = np.log1p(
        inner_train["effort_hours"].to_numpy()
    )

    actual = validation_df["effort_hours"].to_numpy()

    print("Training feature shape:", X_train.shape)
    print("Validation feature shape:", X_validation.shape)

    # --------------------------------------------------------
    # RIDGE BASELINE
    # --------------------------------------------------------

    print("\n" + "=" * 75)
    print("TRAINING RIDGE BASELINE")
    print("=" * 75)

    ridge = Ridge(alpha=RIDGE_ALPHA)

    ridge.fit(X_train, y_train)

    ridge_predictions = np.clip(
        np.expm1(ridge.predict(X_validation)),
        a_min=0,
        a_max=None,
    )

    ridge_metrics = calculate_metrics(
        actual,
        ridge_predictions,
        "Ridge",
    )

    print("Ridge validation MAE:",
          round(ridge_metrics["MAE_hours"], 4))

    # --------------------------------------------------------
    # EXTRA TREES
    # --------------------------------------------------------

    print("\n" + "=" * 75)
    print("TRAINING EXTRA TREES")
    print("=" * 75)

    print("Configuration:", EXTRA_TREES_CONFIG)

    extra_trees = ExtraTreesRegressor(
        **EXTRA_TREES_CONFIG
    )

    extra_trees.fit(X_train, y_train)

    extra_trees_predictions = np.clip(
        np.expm1(
            extra_trees.predict(X_validation)
        ),
        a_min=0,
        a_max=None,
    )

    extra_trees_metrics = calculate_metrics(
        actual,
        extra_trees_predictions,
        "ExtraTrees",
    )

    print("\nExtra Trees validation MAE:",
          round(extra_trees_metrics["MAE_hours"], 4))

    # --------------------------------------------------------
    # VALIDATION COMPARISON
    # --------------------------------------------------------

    metrics_df = pd.DataFrame([
        ridge_metrics,
        extra_trees_metrics,
    ])

    predictions_df = pd.DataFrame({
        "id": validation_df["id"].to_numpy(),
        "project_key": validation_df["project_key"].to_numpy(),
        "actual_hours": actual,
        "ridge_predicted_hours": ridge_predictions,
        "extra_trees_predicted_hours": extra_trees_predictions,
    })

    predictions_df["ridge_absolute_error"] = np.abs(
        actual - ridge_predictions
    )

    predictions_df["extra_trees_absolute_error"] = np.abs(
        actual - extra_trees_predictions
    )

    metrics_path = (
        REPORT_DIR / f"validation_metrics_{timestamp}.csv"
    )

    predictions_path = (
        REPORT_DIR / f"validation_predictions_{timestamp}.csv"
    )

    metadata_path = (
        REPORT_DIR / f"experiment_metadata_{timestamp}.csv"
    )

    metrics_df.to_csv(metrics_path, index=False)
    predictions_df.to_csv(predictions_path, index=False)

    # --------------------------------------------------------
    # DECISION
    # --------------------------------------------------------

    ridge_mae = ridge_metrics["MAE_hours"]
    extra_mae = extra_trees_metrics["MAE_hours"]

    improvement = (
        (ridge_mae - extra_mae) / ridge_mae * 100
        if ridge_mae > 0
        else 0
    )

    print("\n" + "=" * 75)
    print("VALIDATION RESULTS")
    print("=" * 75)

    print(
        metrics_df[
            [
                "model",
                "MAE_hours",
                "RMSE_hours",
                "R2",
                "within_50_percent",
                "MAE_actual_20h_plus",
                "MAE_actual_100h_plus",
            ]
        ].to_string(index=False)
    )

    print(
        "\nExtra Trees MAE improvement over Ridge:",
        round(improvement, 2),
        "%",
    )

    if extra_mae < ridge_mae:
        print("\nExtra Trees has lower validation MAE.")
    elif extra_mae > ridge_mae:
        print("\nRidge has lower validation MAE.")
    else:
        print("\nBoth models have equal validation MAE.")

    metadata = pd.DataFrame([
        {"item": "total_valid_records", "value": len(df)},
        {"item": "unique_projects", "value": df["project_key"].nunique()},
        {"item": "outer_train_records", "value": len(outer_train)},
        {"item": "reserved_test_records", "value": len(test_df)},
        {"item": "inner_train_records", "value": len(inner_train)},
        {"item": "validation_records", "value": len(validation_df)},
        {"item": "outer_overlap_removed", "value": outer_removed},
        {"item": "validation_overlap_removed", "value": validation_removed},
        {"item": "ridge_alpha", "value": RIDGE_ALPHA},
        {"item": "extra_trees_config", "value": str(EXTRA_TREES_CONFIG)},
        {"item": "random_state", "value": RANDOM_STATE},
        {"item": "validation_random_state", "value": VALIDATION_RANDOM_STATE},
        {"item": "max_text_length", "value": MAX_TEXT_LENGTH},
        {"item": "test_used_for_model_selection", "value": False},
    ])

    metadata.to_csv(metadata_path, index=False)

    print("\n" + "=" * 75)
    print("EXPERIMENT COMPLETED")
    print("=" * 75)

    print("Reports folder:", REPORT_DIR)
    print("Metrics:", metrics_path.name)
    print("Predictions:", predictions_path.name)
    print("Metadata:", metadata_path.name)

    print("\nTest data was NOT used for model selection.")
    print("No production model was saved or overwritten.")
    print("No PostgreSQL database was accessed.")
    print("Original SQLite database was opened read-only.")


if __name__ == "__main__":
    main()
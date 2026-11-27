import re
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from sklearn.compose import TransformedTargetRegressor
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import Ridge
from sklearn.metrics import (
    mean_absolute_error,
    mean_squared_error,
    r2_score,
)
from sklearn.model_selection import GroupShuffleSplit
from sklearn.pipeline import Pipeline, FeatureUnion
from sklearn.pipeline import FeatureUnion


# ============================================================
# 1. CONFIGURATION
# ============================================================

BASE_DIR = Path(__file__).resolve().parent

DATABASE_PATH = (
    BASE_DIR
    / "datasets"
    / "josse_original"
    / "josse"
    / "JOSSE_18092020.sqlite3"
)

# IMPORTANT:
# Never overwrite the currently active production model.
CANDIDATE_MODEL_PATH = (
    BASE_DIR
    / "models"
    / "effort_candidate.joblib"
)

MAX_TEXT_LENGTH = 20_000

RANDOM_STATE = 42

TEST_SIZE = 0.20
VALIDATION_SIZE = 0.20

RUN_EXPERIMENTS = True


# ============================================================
# 2. LOAD DATASET
# ============================================================

def load_dataset() -> pd.DataFrame:
    """Load historical issue records from JOSSE."""

    if not DATABASE_PATH.exists():
        raise FileNotFoundError(
            f"Dataset not found: {DATABASE_PATH}"
        )

    with sqlite3.connect(
        f"file:{DATABASE_PATH.resolve().as_posix()}?mode=ro",
        uri=True,
    ) as connection:

        df = pd.read_sql_query(
            """
            SELECT
                id,
                corpus,
                actual_effort
            FROM "case"
            WHERE actual_effort > 0
            """,
            connection,
        )

    df = df.dropna(
        subset=["id", "corpus", "actual_effort"]
    ).copy()

    df["id"] = df["id"].astype(str)

    df["corpus"] = (
        df["corpus"]
        .astype(str)
        .str.strip()
    )

    df["actual_effort"] = pd.to_numeric(
        df["actual_effort"],
        errors="coerce",
    )

    df = df.dropna(
        subset=["actual_effort"]
    )

    df = df[
        (df["corpus"] != "")
        & (df["actual_effort"] > 0)
    ].copy()

    # Dataset stores actual effort in seconds.
    df["effort_hours"] = (
        df["actual_effort"] / 3600.0
    )

    # Project identifier, used only for splitting.
    df["project_group"] = (
        df["id"]
        .str.split("-", n=1)
        .str[0]
    )

    return df.reset_index(drop=True)


# ============================================================
# 3. TEXT NORMALIZATION
# ============================================================

def normalize_text(text: str) -> str:
    """
    Normalize formatting differences for duplicate detection.

    Does not attempt semantic understanding.
    """

    text = str(text).lower()

    text = re.sub(
        r"\s+",
        " ",
        text,
    )

    return text.strip()


def prepare_text_columns(
    df: pd.DataFrame,
) -> pd.DataFrame:

    df = df.copy()

    df["normalized_text"] = (
        df["corpus"]
        .apply(normalize_text)
    )

    # Limit model input length after normalization.
    df["model_text"] = (
        df["corpus"]
        .str.slice(0, MAX_TEXT_LENGTH)
    )

    return df


# ============================================================
# 4. DATASET AUDIT
# ============================================================

def audit_dataset(
    df: pd.DataFrame,
) -> None:

    print("\n" + "=" * 65)
    print("DATASET AUDIT")
    print("=" * 65)

    print(f"Total records: {len(df)}")

    print(
        "Unique projects:",
        df["project_group"].nunique(),
    )

    print(
        "Unique descriptions:",
        df["normalized_text"].nunique(),
    )

    print("\nEffort distribution (hours):")

    print(
        df["effort_hours"]
        .describe(
            percentiles=[
                0.25,
                0.50,
                0.75,
                0.90,
                0.95,
                0.99,
            ]
        )
        .to_string()
    )

    duplicate_mask = df.duplicated(
        subset=["normalized_text"],
        keep=False,
    )

    duplicates = df[duplicate_mask]

    print("\nDuplicate records:", len(duplicates))

    conflicts = (
        duplicates.groupby("normalized_text")
        .agg(
            records=("id", "count"),
            unique_efforts=("effort_hours", "nunique"),
        )
    )

    conflicts = conflicts[
        conflicts["unique_efforts"] > 1
    ]

    print(
        "Descriptions with conflicting effort:",
        len(conflicts),
    )

    print("\nTop 10 highest effort records:")

    print(
        df.nlargest(10, "effort_hours")[
            ["id", "effort_hours"]
        ].to_string(index=False)
    )


# ============================================================
# 5. AGGREGATE TRAINING DATA
# ============================================================

def aggregate_training_data(
    df: pd.DataFrame,
) -> pd.DataFrame:
    """
    Represent repeated descriptions with median historical effort.

    Conflicting labels are not arbitrarily discarded.
    Their median becomes the training target for that description.
    """

    aggregated = (
        df.groupby(
            "normalized_text",
            as_index=False,
        )
        .agg(
            model_text=("model_text", "first"),
            effort_hours=("effort_hours", "median"),
            project_group=("project_group", "first"),
            source_records=("id", "count"),
        )
    )

    return aggregated.reset_index(drop=True)


# ============================================================
# 6. REMOVE EXACT DESCRIPTION OVERLAP
# ============================================================

def remove_text_overlap(
    training_df: pd.DataFrame,
    evaluation_df: pd.DataFrame,
) -> pd.DataFrame:
    """
    Prevent identical normalized descriptions from appearing
    in both training and evaluation data.
    """

    evaluation_texts = set(
        evaluation_df["normalized_text"]
    )

    filtered = training_df[
        ~training_df["normalized_text"].isin(
            evaluation_texts
        )
    ].copy()

    return filtered.reset_index(drop=True)


# ============================================================
# 7. MODEL CONFIGURATIONS
# ============================================================

def build_model(
    model_name: str,
) -> TransformedTargetRegressor:

    if model_name == "word_ridge_1":

        features = TfidfVectorizer(
            max_features=50_000,
            ngram_range=(1, 2),
            min_df=2,
            max_df=0.98,
            stop_words="english",
            sublinear_tf=True,
        )

        alpha = 1.0

    elif model_name == "word_ridge_10":

        features = TfidfVectorizer(
            max_features=50_000,
            ngram_range=(1, 2),
            min_df=2,
            max_df=0.98,
            stop_words="english",
            sublinear_tf=True,
        )

        alpha = 10.0

    elif model_name == "word_char_ridge":

        features = FeatureUnion(
            [
                (
                    "word",
                    TfidfVectorizer(
                        analyzer="word",
                        max_features=50_000,
                        ngram_range=(1, 2),
                        min_df=2,
                        max_df=0.98,
                        stop_words="english",
                        sublinear_tf=True,
                    ),
                ),
                (
                    "char",
                    TfidfVectorizer(
                        analyzer="char_wb",
                        max_features=30_000,
                        ngram_range=(3, 5),
                        min_df=2,
                        sublinear_tf=True,
                    ),
                ),
            ]
        )

        alpha = 10.0

    else:
        raise ValueError(
            f"Unknown model configuration: {model_name}"
        )

    pipeline = Pipeline(
        [
            ("tfidf", features),
            ("ridge", Ridge(alpha=alpha)),
        ]
    )

    return TransformedTargetRegressor(
        regressor=pipeline,
        func=np.log1p,
        inverse_func=np.expm1,
    )


# ============================================================
# 8. METRICS
# ============================================================

def calculate_metrics(
    actual,
    predictions,
) -> dict:

    predictions = np.maximum(
        predictions,
        0,
    )

    return {
        "mae_hours": float(
            mean_absolute_error(
                actual,
                predictions,
            )
        ),
        "rmse_hours": float(
            np.sqrt(
                mean_squared_error(
                    actual,
                    predictions,
                )
            )
        ),
        "r2": float(
            r2_score(
                actual,
                predictions,
            )
        ),
    }


# ============================================================
# 9. PROJECT-WISE OUTER SPLIT
# ============================================================

def create_outer_split(
    df: pd.DataFrame,
):

    splitter = GroupShuffleSplit(
        n_splits=1,
        test_size=TEST_SIZE,
        random_state=RANDOM_STATE,
    )

    train_indices, test_indices = next(
        splitter.split(
            df,
            groups=df["project_group"],
        )
    )

    training_df = df.iloc[
        train_indices
    ].copy()

    testing_df = df.iloc[
        test_indices
    ].copy()

    # Purge exact descriptions shared with test data.
    training_df = remove_text_overlap(
        training_df,
        testing_df,
    )

    return (
        training_df.reset_index(drop=True),
        testing_df.reset_index(drop=True),
    )


# ============================================================
# 10. VALIDATION SPLIT
# ============================================================

def create_validation_split(
    df: pd.DataFrame,
):

    splitter = GroupShuffleSplit(
        n_splits=1,
        test_size=VALIDATION_SIZE,
        random_state=RANDOM_STATE + 1,
    )

    train_indices, validation_indices = next(
        splitter.split(
            df,
            groups=df["project_group"],
        )
    )

    training_df = df.iloc[
        train_indices
    ].copy()

    validation_df = df.iloc[
        validation_indices
    ].copy()

    # Prevent exact description leakage here too.
    training_df = remove_text_overlap(
        training_df,
        validation_df,
    )

    return (
        training_df.reset_index(drop=True),
        validation_df.reset_index(drop=True),
    )


# ============================================================
# 11. MODEL EXPERIMENTS
# ============================================================

def select_best_model(
    training_df: pd.DataFrame,
):

    inner_train_df, validation_df = (
        create_validation_split(training_df)
    )

    if inner_train_df.empty or validation_df.empty:
        raise ValueError(
            "Training or validation dataset is empty."
        )

    # Aggregate repeated descriptions only in training.
    aggregated_train = aggregate_training_data(
        inner_train_df
    )

    print("\n" + "=" * 65)
    print("MODEL EXPERIMENTS")
    print("=" * 65)

    print(
        "Validation projects:",
        validation_df["project_group"].nunique(),
    )

    print(
        "Training unique descriptions:",
        len(aggregated_train),
    )

    configurations = [
        "word_ridge_1",
        "word_ridge_10",
        "word_char_ridge",
    ]

    results = []

    for model_name in configurations:

        print(
            f"\nTraining configuration: {model_name}"
        )

        model = build_model(model_name)

        model.fit(
            aggregated_train["model_text"],
            aggregated_train["effort_hours"],
        )

        predictions = model.predict(
            validation_df["model_text"]
        )

        metrics = calculate_metrics(
            validation_df["effort_hours"],
            predictions,
        )

        results.append(
            {
                "model_name": model_name,
                **metrics,
            }
        )

        print(
            f"Validation MAE: "
            f"{metrics['mae_hours']:.3f} hours"
        )

        print(
            f"Validation RMSE: "
            f"{metrics['rmse_hours']:.3f} hours"
        )

        print(
            f"Validation R2: "
            f"{metrics['r2']:.4f}"
        )

    results_df = pd.DataFrame(results)

    print("\n--- VALIDATION COMPARISON ---")

    print(
        results_df
        .sort_values("mae_hours")
        .to_string(index=False)
    )

    best_name = (
        results_df
        .sort_values("mae_hours")
        .iloc[0]["model_name"]
    )

    print(
        f"\nSelected configuration: {best_name}"
    )

    return best_name, results_df


# ============================================================
# 12. FINAL TRAINING AND TEST EVALUATION
# ============================================================

def train_and_evaluate(
    df: pd.DataFrame,
) -> None:

    training_df, testing_df = (
        create_outer_split(df)
    )

    if training_df.empty or testing_df.empty:
        raise ValueError(
            "Outer training or testing dataset is empty."
        )

    print("\n" + "=" * 65)
    print("FINAL DATA SPLIT")
    print("=" * 65)

    print("Training records:", len(training_df))
    print("Testing records:", len(testing_df))

    print(
        "Training projects:",
        training_df["project_group"].nunique(),
    )

    print(
        "Testing projects:",
        testing_df["project_group"].nunique(),
    )

    overlap = (
        set(training_df["normalized_text"])
        & set(testing_df["normalized_text"])
    )

    print(
        "Exact description overlap:",
        len(overlap),
    )

    # Select configuration using validation only.
    best_name, validation_results = (
        select_best_model(training_df)
    )

    # Aggregate final training data.
    aggregated_train = aggregate_training_data(
        training_df
    )

    # Train selected model on all permitted training data.
    final_model = build_model(best_name)

    print("\nTraining final candidate model...")

    final_model.fit(
        aggregated_train["model_text"],
        aggregated_train["effort_hours"],
    )

    # Evaluate once on untouched outer test data.
    predictions = final_model.predict(
        testing_df["model_text"]
    )

    model_metrics = calculate_metrics(
        testing_df["effort_hours"],
        predictions,
    )

    # Baseline: median effort of training data.
    baseline_predictions = np.full(
        len(testing_df),
        aggregated_train["effort_hours"].median(),
    )

    baseline_metrics = calculate_metrics(
        testing_df["effort_hours"],
        baseline_predictions,
    )

    beats_baseline = (
        model_metrics["mae_hours"]
        < baseline_metrics["mae_hours"]
    )

    # Evaluate by unique descriptions too.
    test_unique = aggregate_training_data(
        testing_df
    )

    unique_predictions = final_model.predict(
        test_unique["model_text"]
    )

    unique_metrics = calculate_metrics(
        test_unique["effort_hours"],
        unique_predictions,
    )

    # ========================================================
    # SAVE CANDIDATE ONLY
    # ========================================================

    trained_at = datetime.now(
        timezone.utc
    )

    candidate = {
        "model": final_model,
        "model_name": best_name,
        "model_type": (
            "TF-IDF + Ridge Regression"
        ),
        "target_unit": "hours",
        "input_features": [
            "corpus",
        ],
        "max_text_length": MAX_TEXT_LENGTH,
        "random_state": RANDOM_STATE,
        "trained_at": trained_at.isoformat(),
        "training_strategy": (
            "Median effort per normalized description"
        ),
        "evaluation_protocol": (
            "Project-wise split with exact description overlap removed"
        ),
        "dataset_rows": len(df),
        "training_rows": len(aggregated_train),
        "testing_rows": len(testing_df),
        "training_projects": int(
            training_df["project_group"].nunique()
        ),
        "testing_projects": int(
            testing_df["project_group"].nunique()
        ),
        "evaluation_metrics": model_metrics,
        "unique_description_metrics": unique_metrics,
        "baseline_metrics": baseline_metrics,
        "validation_results": (
            validation_results.to_dict(
                orient="records"
            )
        ),
        "beats_median_baseline": bool(
            beats_baseline
        ),
    }

    CANDIDATE_MODEL_PATH.parent.mkdir(
        parents=True,
        exist_ok=True,
    )

    joblib.dump(
        candidate,
        CANDIDATE_MODEL_PATH,
    )

    # ========================================================
    # RESULTS
    # ========================================================

    print("\n" + "=" * 65)
    print("FINAL CANDIDATE MODEL RESULTS")
    print("=" * 65)

    print("Selected model:", best_name)

    print(
        f"\nModel MAE: "
        f"{model_metrics['mae_hours']:.3f} hours"
    )

    print(
        f"Model RMSE: "
        f"{model_metrics['rmse_hours']:.3f} hours"
    )

    print(
        f"Model R2: "
        f"{model_metrics['r2']:.4f}"
    )

    print("\nMedian baseline:")

    print(
        f"Baseline MAE: "
        f"{baseline_metrics['mae_hours']:.3f} hours"
    )

    print(
        f"Baseline RMSE: "
        f"{baseline_metrics['rmse_hours']:.3f} hours"
    )

    print(
        f"Baseline R2: "
        f"{baseline_metrics['r2']:.4f}"
    )

    print("\nUnique-description evaluation:")

    print(
        f"Unique description MAE: "
        f"{unique_metrics['mae_hours']:.3f} hours"
    )

    print(
        "\nBeats median baseline:",
        beats_baseline,
    )

    print(
        "\nCandidate saved:",
        CANDIDATE_MODEL_PATH,
    )

    print(
        "\nExisting production model was NOT modified."
    )


# ============================================================
# 13. MAIN
# ============================================================

def main():

    print("Loading JOSSE dataset...")

    df = load_dataset()

    df = prepare_text_columns(df)

    audit_dataset(df)

    if not RUN_EXPERIMENTS:

        print(
            "\nExperiment mode disabled."
        )

        return

    print("\nStarting model experiments...")

    train_and_evaluate(df)


if __name__ == "__main__":
    main()
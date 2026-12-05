import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.pipeline import FeatureUnion
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupShuffleSplit
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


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

REPORT_DIR = (
    BASE_DIR
    / "reports"
    / "duplicate_training_impact"
)

RANDOM_STATE = 42
VALIDATION_RANDOM_STATE = 43
TEST_SIZE = 0.20
VALIDATION_SIZE = 0.20
MAX_TEXT_LENGTH = 20000

RIDGE_ALPHA = 10.0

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
# 3. LOAD AND PREPARE DATA
# ============================================================

def normalize_text(value):

    if pd.isna(value):
        return ""

    return " ".join(
        str(value).lower().split()
    )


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

    df = df.dropna(
        subset=["actual_effort"]
    ).copy()

    # Negative effort values are invalid for this target.
    # Zero effort is retained.

    df = df[
        df["actual_effort"] >= 0
    ].copy()

    df["normalized_text"] = df["corpus"].apply(
        normalize_text
    )

    df = df[
        df["normalized_text"].str.len() > 0
    ].copy()

    df["model_text"] = (
        df["corpus"]
        .str.slice(0, MAX_TEXT_LENGTH)
    )

    # Dataset effort is stored in seconds.
    df["effort_hours"] = (
        df["actual_effort"] / 3600.0
    )

    # Example: PROJECT-123 -> PROJECT

    df["project_key"] = (
        df["id"]
        .str.extract(
            r"^([A-Za-z][A-Za-z0-9_]*)-"
        )[0]
        .fillna("UNKNOWN")
        .str.upper()
    )

    return df.reset_index(drop=True)


# ============================================================
# 4. DATASET DUPLICATE AUDIT
# ============================================================

def audit_duplicates(df):

    print("\n" + "=" * 75)
    print("1. DATASET DUPLICATE AUDIT")
    print("=" * 75)

    total_records = len(df)

    unique_descriptions = (
        df["normalized_text"].nunique()
    )

    duplicate_groups = (
        df.groupby("normalized_text")
        .agg(
            records=("id", "size"),
            unique_efforts=("effort_hours", "nunique"),
            unique_projects=("project_key", "nunique"),
            min_effort=("effort_hours", "min"),
            median_effort=("effort_hours", "median"),
            max_effort=("effort_hours", "max"),
        )
        .reset_index()
    )

    duplicate_groups = duplicate_groups[
        duplicate_groups["records"] > 1
    ].copy()

    conflicting_groups = duplicate_groups[
        duplicate_groups["unique_efforts"] > 1
    ].copy()

    duplicate_rows_beyond_first = int(
        (duplicate_groups["records"] - 1).sum()
    )

    duplicated_records_total = int(
        duplicate_groups["records"].sum()
    )

    print("Total valid records:", total_records)
    print("Unique normalized descriptions:", unique_descriptions)
    print("Duplicate description groups:", len(duplicate_groups))
    print("Records inside duplicate groups:", duplicated_records_total)
    print("Extra rows beyond first occurrence:", duplicate_rows_beyond_first)
    print("Conflicting duplicate groups:", len(conflicting_groups))

    print(
        "Rows inside conflicting groups:",
        int(conflicting_groups["records"].sum()),
    )

    print(
        "Projects represented in duplicate groups:",
        int(
            df[
                df["normalized_text"].isin(
                    duplicate_groups["normalized_text"]
                )
            ]["project_key"].nunique()
        ),
    )

    duplicate_groups.to_csv(
        REPORT_DIR / "duplicate_group_audit.csv",
        index=False,
    )

    conflicting_groups.to_csv(
        REPORT_DIR / "conflicting_duplicate_groups.csv",
        index=False,
    )

    return duplicate_groups, conflicting_groups


# ============================================================
# 5. LEAKAGE-SAFE PROJECT-WISE SPLIT
# ============================================================

def purge_text_overlap(train_df, evaluation_df):

    evaluation_texts = set(
        evaluation_df["normalized_text"]
    )

    before = len(train_df)

    train_df = train_df[
        ~train_df["normalized_text"].isin(
            evaluation_texts
        )
    ].copy()

    removed = before - len(train_df)

    return train_df.reset_index(drop=True), removed


def create_outer_split(df):

    splitter = GroupShuffleSplit(
        n_splits=1,
        test_size=TEST_SIZE,
        random_state=RANDOM_STATE,
    )

    train_indices, test_indices = next(
        splitter.split(
            df,
            groups=df["project_key"],
        )
    )

    train_df = df.iloc[train_indices].copy()
    test_df = df.iloc[test_indices].copy()

    train_df, removed = purge_text_overlap(
        train_df,
        test_df,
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

    inner_train = train_df.iloc[
        train_indices
    ].copy()

    validation_df = train_df.iloc[
        validation_indices
    ].copy()

    inner_train, removed = purge_text_overlap(
        inner_train,
        validation_df,
    )

    return (
        inner_train.reset_index(drop=True),
        validation_df.reset_index(drop=True),
        removed,
    )


# ============================================================
# 6. CREATE ORIGINAL / DEDUPLICATED TRAINING DATA
# ============================================================

def create_training_variants(train_df):

    original = train_df.copy().reset_index(drop=True)

    # One normalized description = one training record.
    # Median effort reduces the influence of conflicting labels.
    # First original description is retained as model input.

    deduplicated = (
        train_df.groupby(
            "normalized_text",
            as_index=False,
            sort=False,
        )
        .agg(
            model_text=("model_text", "first"),
            effort_hours=("effort_hours", "median"),
            project_key=("project_key", "first"),
            original_records=("id", "size"),
        )
    )

    return original, deduplicated.reset_index(drop=True)


# ============================================================
# 7. MODEL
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


def train_model(train_df):

    if len(train_df) < 10:
        raise ValueError(
            "Not enough training records."
        )

    vectorizer = build_vectorizer()

    X_train = vectorizer.fit_transform(
        train_df["model_text"].tolist()
    )

    y_train = np.log1p(
        train_df["effort_hours"].to_numpy()
    )

    model = Ridge(
        alpha=RIDGE_ALPHA
    )

    model.fit(
        X_train,
        y_train,
    )

    return vectorizer, model


def predict_model(vectorizer, model, evaluation_df):

    X = vectorizer.transform(
        evaluation_df["model_text"].tolist()
    )

    predictions_log = model.predict(X)

    predictions = np.expm1(
        predictions_log
    )

    return np.clip(
        predictions,
        a_min=0,
        a_max=None,
    )


# ============================================================
# 8. EVALUATION
# ============================================================

def calculate_metrics(
    actual,
    predicted,
    training_median,
    variant,
    split_name,
):

    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    median_predictions = np.full(
        len(actual),
        training_median,
        dtype=float,
    )

    absolute_errors = np.abs(
        actual - predicted
    )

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
        "variant": variant,
        "split": split_name,
        "records": len(actual),
        "MAE_hours": mean_absolute_error(
            actual,
            predicted,
        ),
        "RMSE_hours": np.sqrt(
            mean_squared_error(
                actual,
                predicted,
            )
        ),
        "R2": r2_score(
            actual,
            predicted,
        ),
        "Median_baseline_MAE_hours": (
            mean_absolute_error(
                actual,
                median_predictions,
            )
        ),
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

        count = int(mask.sum())

        result[f"records_actual_{threshold}h_plus"] = count

        if count:
            result[f"MAE_actual_{threshold}h_plus"] = (
                mean_absolute_error(
                    actual[mask],
                    predicted[mask],
                )
            )
        else:
            result[f"MAE_actual_{threshold}h_plus"] = np.nan

    return result


def evaluate_variant(
    train_df,
    evaluation_df,
    variant,
    split_name,
):

    vectorizer, model = train_model(
        train_df
    )

    predictions = predict_model(
        vectorizer,
        model,
        evaluation_df,
    )

    training_median = float(
        train_df["effort_hours"].median()
    )

    metrics = calculate_metrics(
        actual=evaluation_df["effort_hours"],
        predicted=predictions,
        training_median=training_median,
        variant=variant,
        split_name=split_name,
    )

    predictions_df = pd.DataFrame({
        "id": evaluation_df["id"].to_numpy(),
        "project_key": evaluation_df["project_key"].to_numpy(),
        "actual_hours": evaluation_df["effort_hours"].to_numpy(),
        "predicted_hours": predictions,
        "absolute_error_hours": np.abs(
            evaluation_df["effort_hours"].to_numpy()
            - predictions
        ),
        "variant": variant,
        "split": split_name,
    })

    return metrics, predictions_df


# ============================================================
# 9. MAIN EXPERIMENT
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
    print("ORIGINAL VS DEDUPLICATED TRAINING EXPERIMENT")
    print("=" * 75)

    print("\nDataset:", DATABASE_PATH)
    print("Reports:", REPORT_DIR)
    print("Timestamp:", timestamp)

    connection = get_connection()

    try:
        df = load_data(connection)
    finally:
        connection.close()

    print("\nLoaded valid records:", len(df))
    print("Unique projects:", df["project_key"].nunique())

    duplicate_groups, conflicting_groups = (
        audit_duplicates(df)
    )

    # Outer project-wise test split.

    outer_train, test_df, outer_removed = (
        create_outer_split(df)
    )

    print("\n" + "=" * 75)
    print("2. OUTER PROJECT-WISE SPLIT")
    print("=" * 75)

    print("Training records after overlap purge:", len(outer_train))
    print("Test records:", len(test_df))
    print("Training projects:", outer_train["project_key"].nunique())
    print("Test projects:", test_df["project_key"].nunique())
    print("Train rows removed due to test text overlap:", outer_removed)

    remaining_overlap = (
        set(outer_train["normalized_text"])
        & set(test_df["normalized_text"])
    )

    print("Remaining train/test exact text overlap:", len(remaining_overlap))

    if remaining_overlap:
        raise RuntimeError(
            "Text leakage detected between train and test."
        )

    # Inner validation split.

    inner_train, validation_df, validation_removed = (
        create_validation_split(outer_train)
    )

    print("\n" + "=" * 75)
    print("3. INNER VALIDATION SPLIT")
    print("=" * 75)

    print("Inner training records:", len(inner_train))
    print("Validation records:", len(validation_df))
    print("Inner training projects:", inner_train["project_key"].nunique())
    print("Validation projects:", validation_df["project_key"].nunique())
    print("Training rows removed due to validation overlap:", validation_removed)

    validation_overlap = (
        set(inner_train["normalized_text"])
        & set(validation_df["normalized_text"])
    )

    print("Remaining train/validation text overlap:", len(validation_overlap))

    if validation_overlap:
        raise RuntimeError(
            "Text leakage detected between train and validation."
        )

    # Two training variants.

    original_validation, deduplicated_validation = (
        create_training_variants(inner_train)
    )

    original_final, deduplicated_final = (
        create_training_variants(outer_train)
    )

    print("\n" + "=" * 75)
    print("4. TRAINING DATA COMPARISON")
    print("=" * 75)

    print(
        "Validation original rows:",
        len(original_validation),
    )

    print(
        "Validation deduplicated rows:",
        len(deduplicated_validation),
    )

    print(
        "Final original rows:",
        len(original_final),
    )

    print(
        "Final deduplicated rows:",
        len(deduplicated_final),
    )

    print(
        "Final training rows reduced:",
        len(original_final) - len(deduplicated_final),
    )

    # Validation comparison.

    validation_results = []
    validation_predictions = []

    print("\n" + "=" * 75)
    print("5. VALIDATION EXPERIMENT")
    print("=" * 75)

    for variant, training_data in [
        ("original", original_validation),
        ("deduplicated", deduplicated_validation),
    ]:

        print(f"\nTraining validation model: {variant}")

        metrics, predictions = evaluate_variant(
            training_data,
            validation_df,
            variant,
            "validation",
        )

        validation_results.append(metrics)
        validation_predictions.append(predictions)

        print(
            "Validation MAE:",
            round(metrics["MAE_hours"], 4),
        )

        print(
            "Validation RMSE:",
            round(metrics["RMSE_hours"], 4),
        )

        print(
            "Validation R2:",
            round(metrics["R2"], 4),
        )

    validation_metrics_df = pd.DataFrame(
        validation_results
    )

    validation_metrics_df.to_csv(
        REPORT_DIR / f"validation_metrics_{timestamp}.csv",
        index=False,
    )

    pd.concat(
        validation_predictions,
        ignore_index=True,
    ).to_csv(
        REPORT_DIR / f"validation_predictions_{timestamp}.csv",
        index=False,
    )

    # Final test comparison.
    # Test set is the same for both approaches.

    test_results = []
    test_predictions = []

    print("\n" + "=" * 75)
    print("6. FINAL TEST EXPERIMENT")
    print("=" * 75)

    for variant, training_data in [
        ("original", original_final),
        ("deduplicated", deduplicated_final),
    ]:

        print(f"\nTraining final model: {variant}")

        metrics, predictions = evaluate_variant(
            training_data,
            test_df,
            variant,
            "test",
        )

        test_results.append(metrics)
        test_predictions.append(predictions)

        print(
            "Test MAE:",
            round(metrics["MAE_hours"], 4),
        )

        print(
            "Test RMSE:",
            round(metrics["RMSE_hours"], 4),
        )

        print(
            "Test R2:",
            round(metrics["R2"], 4),
        )

        print(
            "Test within 50% relative error:",
            round(metrics["within_50_percent"], 2),
            "%",
        )

        print(
            "Test MAE for actual effort >=20h:",
            metrics["MAE_actual_20h_plus"],
        )

    test_metrics_df = pd.DataFrame(
        test_results
    )

    test_predictions_df = pd.concat(
        test_predictions,
        ignore_index=True,
    )

    test_metrics_df.to_csv(
        REPORT_DIR / f"test_metrics_{timestamp}.csv",
        index=False,
    )

    test_predictions_df.to_csv(
        REPORT_DIR / f"test_predictions_{timestamp}.csv",
        index=False,
    )

    # --------------------------------------------------------
    # Final comparison
    # --------------------------------------------------------

    original_test = test_metrics_df[
        test_metrics_df["variant"] == "original"
    ].iloc[0]

    deduplicated_test = test_metrics_df[
        test_metrics_df["variant"] == "deduplicated"
    ].iloc[0]

    mae_change = (
        original_test["MAE_hours"]
        - deduplicated_test["MAE_hours"]
    )

    mae_improvement_percentage = (
        mae_change / original_test["MAE_hours"] * 100
        if original_test["MAE_hours"] != 0
        else 0
    )

    comparison = pd.DataFrame([
        {
            "metric": "Test MAE",
            "original": original_test["MAE_hours"],
            "deduplicated": deduplicated_test["MAE_hours"],
        },
        {
            "metric": "Test RMSE",
            "original": original_test["RMSE_hours"],
            "deduplicated": deduplicated_test["RMSE_hours"],
        },
        {
            "metric": "Test R2",
            "original": original_test["R2"],
            "deduplicated": deduplicated_test["R2"],
        },
        {
            "metric": "Within 50% relative error",
            "original": original_test["within_50_percent"],
            "deduplicated": deduplicated_test["within_50_percent"],
        },
        {
            "metric": "High effort MAE >=20h",
            "original": original_test["MAE_actual_20h_plus"],
            "deduplicated": deduplicated_test["MAE_actual_20h_plus"],
        },
        {
            "metric": "High effort MAE >=100h",
            "original": original_test["MAE_actual_100h_plus"],
            "deduplicated": deduplicated_test["MAE_actual_100h_plus"],
        },
    ])

    comparison.to_csv(
        REPORT_DIR / f"final_comparison_{timestamp}.csv",
        index=False,
    )

    print("\n" + "=" * 75)
    print("7. FINAL ORIGINAL VS DEDUPLICATED COMPARISON")
    print("=" * 75)

    print(
        comparison.to_string(
            index=False
        )
    )

    print(
        "\nDeduplication MAE improvement (%):",
        round(mae_improvement_percentage, 2),
    )

    if mae_change > 0:
        print(
            "\nDeduplication reduced test MAE."
        )
    elif mae_change < 0:
        print(
            "\nDeduplication increased test MAE."
        )
    else:
        print(
            "\nBoth approaches produced the same test MAE."
        )

    # --------------------------------------------------------
    # Split and experiment metadata
    # --------------------------------------------------------

    metadata = pd.DataFrame([
        {"item": "total_valid_records", "value": len(df)},
        {"item": "unique_projects", "value": df["project_key"].nunique()},
        {"item": "duplicate_groups", "value": len(duplicate_groups)},
        {"item": "conflicting_duplicate_groups", "value": len(conflicting_groups)},
        {"item": "outer_train_records", "value": len(outer_train)},
        {"item": "test_records", "value": len(test_df)},
        {"item": "outer_train_overlap_removed", "value": outer_removed},
        {"item": "inner_train_records", "value": len(inner_train)},
        {"item": "validation_records", "value": len(validation_df)},
        {"item": "validation_overlap_removed", "value": validation_removed},
        {"item": "ridge_alpha", "value": RIDGE_ALPHA},
        {"item": "random_state", "value": RANDOM_STATE},
        {"item": "validation_random_state", "value": VALIDATION_RANDOM_STATE},
        {"item": "max_text_length", "value": MAX_TEXT_LENGTH},
    ])

    metadata.to_csv(
        REPORT_DIR / f"experiment_metadata_{timestamp}.csv",
        index=False,
    )

    print("\n" + "=" * 75)
    print("EXPERIMENT COMPLETED")
    print("=" * 75)

    print("Reports folder:", REPORT_DIR)

    print("\nGenerated reports:")
    for path in sorted(REPORT_DIR.glob(f"*{timestamp}*.csv")):
        print("-", path.name)

    print("\nNo production model was trained or overwritten.")
    print("No PostgreSQL database was accessed.")
    print("Original SQLite database was opened read-only.")


if __name__ == "__main__":
    main()
import sqlite3
from datetime import datetime, timezone
from pathlib import Path

import numpy as np
import pandas as pd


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
    / "dataset_investigation"
)

REQUIRED_COLUMNS = [
    "id",
    "corpus",
    "actual_effort",
    "expert_estimated_effort",
    "num_comment",
    "num_activities",
    "reference",
]


# ============================================================
# 2. READ-ONLY DATABASE CONNECTION
# ============================================================

def get_connection():

    if not DATABASE_PATH.exists():
        raise FileNotFoundError(
            f"Dataset not found: {DATABASE_PATH}"
        )

    connection = sqlite3.connect(
        f"file:{DATABASE_PATH.resolve().as_posix()}?mode=ro",
        uri=True,
    )

    return connection


# ============================================================
# 3. DATABASE STRUCTURE INVESTIGATION
# ============================================================

def inspect_database(connection, timestamp):

    print("\n" + "=" * 65)
    print("DATABASE STRUCTURE")
    print("=" * 65)

    tables = pd.read_sql_query(
        """
        SELECT name
        FROM sqlite_master
        WHERE type = 'table'
        ORDER BY name
        """,
        connection,
    )

    print("\nAvailable tables:")
    print(tables.to_string(index=False))

    schema_results = []
    table_counts = []

    for table_name in tables["name"]:

        safe_name = table_name.replace('"', '""')

        schema = pd.read_sql_query(
            f'PRAGMA table_info("{safe_name}")',
            connection,
        )

        for _, column in schema.iterrows():

            schema_results.append({
                "table_name": table_name,
                "column_name": column["name"],
                "data_type": column["type"],
                "not_null": column["notnull"],
                "primary_key": column["pk"],
            })

        count = pd.read_sql_query(
            f'SELECT COUNT(*) AS total FROM "{safe_name}"',
            connection,
        )["total"].iloc[0]

        table_counts.append({
            "table_name": table_name,
            "row_count": int(count),
        })

    schema_df = pd.DataFrame(schema_results)
    counts_df = pd.DataFrame(table_counts)

    print("\nTable row counts:")
    print(counts_df.to_string(index=False))

    schema_df.to_csv(
        REPORT_DIR / f"database_schema_{timestamp}.csv",
        index=False,
    )

    counts_df.to_csv(
        REPORT_DIR / f"database_table_counts_{timestamp}.csv",
        index=False,
    )

    return schema_df


# ============================================================
# 4. LOAD CASE DATA
# ============================================================

def load_case_data(connection):

    available_columns = pd.read_sql_query(
        'PRAGMA table_info("case")',
        connection,
    )["name"].tolist()

    selected_columns = [
        column
        for column in REQUIRED_COLUMNS
        if column in available_columns
    ]

    missing_columns = [
        column
        for column in REQUIRED_COLUMNS
        if column not in available_columns
    ]

    print("\nAvailable investigation columns:")
    print(selected_columns)

    if missing_columns:
        print("\nMissing columns:")
        print(missing_columns)

    required_for_analysis = [
        "id",
        "corpus",
        "actual_effort",
    ]

    for column in required_for_analysis:
        if column not in available_columns:
            raise ValueError(
                f"Required column missing: {column}"
            )

    safe_columns = [
        f'"{column}"'
        for column in selected_columns
    ]

    query = f"""
        SELECT {", ".join(safe_columns)}
        FROM "case"
    """

    df = pd.read_sql_query(
        query,
        connection,
    )

    df["id"] = df["id"].astype(str)

    df["corpus"] = (
        df["corpus"]
        .fillna("")
        .astype(str)
        .str.strip()
    )

    numeric_columns = [
        "actual_effort",
        "expert_estimated_effort",
        "num_comment",
        "num_activities",
    ]

    for column in numeric_columns:

        if column in df.columns:

            df[column] = pd.to_numeric(
                df[column],
                errors="coerce",
            )

    df = df.dropna(
        subset=["actual_effort"]
    ).copy()

    df = df[
        df["actual_effort"] > 0
    ].copy()

    # Unit is NOT verified here.
    # This conversion is only conditional:
    # if actual_effort is seconds, this is hours.

    df["actual_hours_if_seconds"] = (
        df["actual_effort"] / 3600.0
    )

    return df.reset_index(drop=True)


# ============================================================
# 5. GENERAL DATA QUALITY AUDIT
# ============================================================

def audit_data_quality(df, timestamp):

    print("\n" + "=" * 65)
    print("DATA QUALITY AUDIT")
    print("=" * 65)

    print("Valid records:", len(df))
    print("Unique IDs:", df["id"].nunique())
    print("Unique descriptions:", df["corpus"].nunique())

    print(
        "Empty descriptions:",
        int((df["corpus"].str.len() == 0).sum()),
    )

    print(
        "Duplicate IDs:",
        int(df["id"].duplicated().sum()),
    )

    quality = []

    for column in df.columns:

        quality.append({
            "column": column,
            "missing_values": int(df[column].isna().sum()),
            "missing_percentage": round(
                df[column].isna().mean() * 100,
                2,
            ),
            "unique_values": int(df[column].nunique()),
        })

    quality_df = pd.DataFrame(quality)

    quality_df.to_csv(
        REPORT_DIR / f"data_quality_{timestamp}.csv",
        index=False,
    )

    print("\nMissing values:")
    print(
        quality_df[
            [
                "column",
                "missing_values",
                "missing_percentage",
            ]
        ].to_string(index=False)
    )


# ============================================================
# 6. EFFORT DISTRIBUTION
# ============================================================

def investigate_effort_distribution(df, timestamp):

    print("\n" + "=" * 65)
    print("ACTUAL EFFORT DISTRIBUTION")
    print("=" * 65)

    print("\nRaw actual_effort values:")
    print(
        df["actual_effort"]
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

    print(
        "\nConditional hours distribution "
        "(only if raw values are seconds):"
    )

    print(
        df["actual_hours_if_seconds"]
        .describe()
        .to_string()
    )

    bins = [
        0,
        3600,
        14400,
        28800,
        72000,
        360000,
        np.inf,
    ]

    labels = [
        "0-1",
        "1-4",
        "4-8",
        "8-20",
        "20-100",
        "100+",
    ]

    df["effort_range_if_seconds"] = pd.cut(
        df["actual_effort"],
        bins=bins,
        labels=labels,
        right=False,
    )

    distribution = (
        df["effort_range_if_seconds"]
        .value_counts(sort=False)
        .rename_axis("effort_range_if_seconds")
        .reset_index(name="records")
    )

    distribution["percentage"] = (
        distribution["records"]
        / len(df)
        * 100
    )

    print("\nEffort ranges:")
    print(distribution.to_string(index=False))

    distribution.to_csv(
        REPORT_DIR / f"effort_distribution_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 7. EXPERT ESTIMATE INVESTIGATION
# ============================================================

def investigate_expert_estimates(df, timestamp):

    if "expert_estimated_effort" not in df.columns:
        print("\nExpert estimate column unavailable.")
        return

    print("\n" + "=" * 65)
    print("EXPERT ESTIMATE INVESTIGATION")
    print("=" * 65)

    expert = df["expert_estimated_effort"]

    print("\nRaw expert estimate distribution:")
    print(expert.describe().to_string())

    print("\nExpert estimate value categories:")

    print("Missing:", int(expert.isna().sum()))
    print("Zero:", int((expert == 0).sum()))
    print("Negative:", int((expert < 0).sum()))
    print("Positive:", int((expert > 0).sum()))

    # Compare only positive values.
    # No unit conversion is applied.

    comparison = df[
        (df["expert_estimated_effort"] > 0)
        & (df["actual_effort"] > 0)
    ].copy()

    if comparison.empty:
        print("\nNo positive estimate/actual pairs found.")
        return

    comparison["raw_difference"] = (
        comparison["expert_estimated_effort"]
        - comparison["actual_effort"]
    )

    comparison["raw_ratio"] = (
        comparison["expert_estimated_effort"]
        / comparison["actual_effort"]
    )

    print(
        "\nPositive expert/actual pairs:",
        len(comparison),
    )

    print(
        "\nRaw estimate vs actual correlation:"
    )

    print(
        comparison[
            [
                "expert_estimated_effort",
                "actual_effort",
            ]
        ]
        .corr(method="spearman")
        .to_string()
    )

    print("\nRaw ratio distribution:")
    print(
        comparison["raw_ratio"]
        .replace([np.inf, -np.inf], np.nan)
        .dropna()
        .describe()
        .to_string()
    )

    comparison[
        [
            "id",
            "corpus",
            "expert_estimated_effort",
            "actual_effort",
            "raw_difference",
            "raw_ratio",
        ]
    ].to_csv(
        REPORT_DIR / f"expert_actual_comparison_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 8. COMMENT AND ACTIVITY INVESTIGATION
# ============================================================

def investigate_count_features(df, timestamp):

    columns = [
        column
        for column in [
            "num_comment",
            "num_activities",
        ]
        if column in df.columns
    ]

    if not columns:
        print("\nNo comment/activity columns available.")
        return

    print("\n" + "=" * 65)
    print("COMMENT AND ACTIVITY INVESTIGATION")
    print("=" * 65)

    summary = []

    for column in columns:

        values = df[column]

        print(f"\n{column} distribution:")
        print(values.describe().to_string())

        summary.append({
            "feature": column,
            "missing": int(values.isna().sum()),
            "zero": int((values == 0).sum()),
            "negative": int((values < 0).sum()),
            "unique": int(values.nunique()),
            "median": values.median(),
            "mean": values.mean(),
            "maximum": values.max(),
        })

    summary_df = pd.DataFrame(summary)

    summary_df.to_csv(
        REPORT_DIR / f"count_feature_summary_{timestamp}.csv",
        index=False,
    )

    correlation_columns = [
        "actual_effort",
        *columns,
    ]

    correlation = df[
        correlation_columns
    ].corr(method="spearman")

    print("\nSpearman correlation:")
    print(correlation.to_string())

    correlation.to_csv(
        REPORT_DIR / f"feature_correlations_{timestamp}.csv"
    )

    # Compare actual effort across count groups.

    for column in columns:

        valid = df[
            df[column].notna()
            & (df[column] >= 0)
        ].copy()

        if valid.empty:
            continue

        try:
            valid["feature_group"] = pd.qcut(
                valid[column],
                q=4,
                duplicates="drop",
            )

            grouped = (
                valid.groupby(
                    "feature_group",
                    observed=False,
                )
                .agg(
                    records=("actual_effort", "count"),
                    median_actual_effort=(
                        "actual_effort",
                        "median",
                    ),
                    mean_actual_effort=(
                        "actual_effort",
                        "mean",
                    ),
                )
                .reset_index()
            )

            print(f"\nEffort by {column} groups:")
            print(grouped.to_string(index=False))

            grouped.to_csv(
                REPORT_DIR
                / f"{column}_effort_groups_{timestamp}.csv",
                index=False,
            )

        except ValueError as error:
            print(
                f"Could not group {column}: {error}"
            )


# ============================================================
# 9. HIGH-EFFORT DESCRIPTION INVESTIGATION
# ============================================================

def investigate_high_effort(df, timestamp):

    print("\n" + "=" * 65)
    print("HIGH-EFFORT TASK INVESTIGATION")
    print("=" * 65)

    high_effort = df.nlargest(
        100,
        "actual_effort",
    ).copy()

    columns = [
        "id",
        "corpus",
        "actual_effort",
        "actual_hours_if_seconds",
    ]

    for optional_column in [
        "expert_estimated_effort",
        "num_comment",
        "num_activities",
        "reference",
    ]:

        if optional_column in high_effort.columns:
            columns.append(optional_column)

    print("\nTop 20 high-effort records:")

    print(
        high_effort[
            columns
        ]
        .head(20)
        .to_string(index=False)
    )

    high_effort[columns].to_csv(
        REPORT_DIR / f"high_effort_tasks_{timestamp}.csv",
        index=False,
    )

    # Compare text length across effort ranges.

    df = df.copy()

    df["description_length"] = (
        df["corpus"].str.len()
    )

    df["word_count"] = (
        df["corpus"].str.split().str.len()
    )

    df["effort_group"] = pd.cut(
        df["actual_hours_if_seconds"],
        bins=[
            0,
            1,
            4,
            8,
            20,
            100,
            np.inf,
        ],
        labels=[
            "0-1h",
            "1-4h",
            "4-8h",
            "8-20h",
            "20-100h",
            "100h+",
        ],
        right=False,
    )

    text_stats = (
        df.groupby(
            "effort_group",
            observed=False,
        )
        .agg(
            records=("id", "count"),
            median_description_length=(
                "description_length",
                "median",
            ),
            median_word_count=(
                "word_count",
                "median",
            ),
            mean_word_count=(
                "word_count",
                "mean",
            ),
        )
        .reset_index()
    )

    print("\nDescription length by effort group:")
    print(text_stats.to_string(index=False))

    text_stats.to_csv(
        REPORT_DIR / f"description_length_analysis_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 10. DUPLICATE DESCRIPTION INVESTIGATION
# ============================================================

def investigate_duplicates(df, timestamp):

    print("\n" + "=" * 65)
    print("DUPLICATE DESCRIPTION INVESTIGATION")
    print("=" * 65)

    normalized = df["corpus"].str.lower().str.replace(
        r"\s+",
        " ",
        regex=True,
    ).str.strip()

    df = df.copy()
    df["normalized_text"] = normalized

    duplicates = (
        df.groupby("normalized_text")
        .agg(
            records=("id", "count"),
            unique_efforts=("actual_effort", "nunique"),
            min_effort=("actual_effort", "min"),
            median_effort=("actual_effort", "median"),
            max_effort=("actual_effort", "max"),
            example_id=("id", "first"),
            description=("corpus", "first"),
        )
        .reset_index()
    )

    duplicates = duplicates[
        duplicates["records"] > 1
    ].copy()

    duplicates["effort_spread"] = (
        duplicates["max_effort"]
        - duplicates["min_effort"]
    )

    conflicts = duplicates[
        duplicates["unique_efforts"] > 1
    ].copy()

    print("Repeated descriptions:", len(duplicates))
    print("Conflicting effort descriptions:", len(conflicts))

    print("\nTop 20 conflicting descriptions:")
    print(
        conflicts.sort_values(
            "effort_spread",
            ascending=False,
        )[
            [
                "example_id",
                "records",
                "unique_efforts",
                "min_effort",
                "median_effort",
                "max_effort",
                "effort_spread",
                "description",
            ]
        ]
        .head(20)
        .to_string(index=False)
    )

    duplicates.to_csv(
        REPORT_DIR / f"duplicate_descriptions_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 11. REFERENCE COLUMN INVESTIGATION
# ============================================================

def investigate_reference(df, timestamp):

    if "reference" not in df.columns:
        print("\nReference column unavailable.")
        return

    print("\n" + "=" * 65)
    print("REFERENCE COLUMN INVESTIGATION")
    print("=" * 65)

    reference = df["reference"]

    print("Missing references:", int(reference.isna().sum()))
    print(
        "Non-missing references:",
        int(reference.notna().sum()),
    )

    print(
        "Unique non-missing references:",
        reference.dropna().nunique(),
    )

    print("\nSample reference values:")

    print(
        reference.dropna()
        .astype(str)
        .drop_duplicates()
        .head(20)
        .to_string(index=False)
    )

    reference_summary = (
        df.assign(
            reference_status=np.where(
                reference.isna(),
                "missing",
                "present",
            )
        )
        .groupby("reference_status")
        .agg(
            records=("id", "count"),
            median_actual_effort=(
                "actual_effort",
                "median",
            ),
            mean_actual_effort=(
                "actual_effort",
                "mean",
            ),
        )
        .reset_index()
    )

    print("\nEffort by reference availability:")
    print(reference_summary.to_string(index=False))

    reference_summary.to_csv(
        REPORT_DIR / f"reference_analysis_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 12. MAIN
# ============================================================

def main():

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    timestamp = datetime.now(
        timezone.utc
    ).strftime("%Y%m%d_%H%M%S")

    print("=" * 65)
    print("JOSSE DATASET INVESTIGATION EXPERIMENT")
    print("=" * 65)

    print("Database:", DATABASE_PATH)
    print("Reports:", REPORT_DIR)

    connection = get_connection()

    try:

        inspect_database(
            connection,
            timestamp,
        )

        df = load_case_data(connection)

    finally:
        connection.close()

    audit_data_quality(
        df,
        timestamp,
    )

    investigate_effort_distribution(
        df,
        timestamp,
    )

    investigate_expert_estimates(
        df,
        timestamp,
    )

    investigate_count_features(
        df,
        timestamp,
    )

    investigate_high_effort(
        df,
        timestamp,
    )

    investigate_duplicates(
        df,
        timestamp,
    )

    investigate_reference(
        df,
        timestamp,
    )

    print("\n" + "=" * 65)
    print("INVESTIGATION COMPLETED")
    print("=" * 65)

    print("Total analyzed records:", len(df))
    print("Reports folder:", REPORT_DIR)

    print(
        "\nNo model was trained, replaced, or modified."
    )

    print(
        "PostgreSQL database was not accessed."
    )


if __name__ == "__main__":
    main()
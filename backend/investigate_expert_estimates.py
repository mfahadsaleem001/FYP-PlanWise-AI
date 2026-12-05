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
    / "expert_estimate_investigation"
)


# ============================================================
# 2. READ-ONLY DATABASE CONNECTION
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
# 3. LOAD DATA
# ============================================================

def load_data(connection):

    query = """
        SELECT
            id,
            corpus,
            actual_effort,
            expert_estimated_effort
        FROM "case"
    """

    df = pd.read_sql_query(query, connection)

    df["id"] = df["id"].astype(str)

    for column in [
        "actual_effort",
        "expert_estimated_effort",
    ]:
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

    # Project key is inferred from the issue ID prefix.
    # Example: PROJECT-123 -> PROJECT

    df["project_key"] = (
        df["id"]
        .str.extract(r"^([A-Za-z][A-Za-z0-9_]*)-")[0]
        .fillna("UNKNOWN")
        .str.upper()
    )

    return df.reset_index(drop=True)


# ============================================================
# 4. INVESTIGATE SENTINEL VALUES
# ============================================================

def investigate_sentinels(df, timestamp):

    print("\n" + "=" * 70)
    print("1. EXPERT ESTIMATE VALUE INVESTIGATION")
    print("=" * 70)

    expert = df["expert_estimated_effort"]

    print("\nTotal actual-effort records:", len(df))
    print("Missing expert estimates:", int(expert.isna().sum()))
    print("Negative expert estimates:", int((expert < 0).sum()))
    print("Zero expert estimates:", int((expert == 0).sum()))
    print("Positive expert estimates:", int((expert > 0).sum()))

    print("\nNegative values frequency:")

    negative_values = (
        expert[expert < 0]
        .value_counts(dropna=False)
        .rename_axis("expert_value")
        .reset_index(name="records")
    )

    print(
        negative_values
        .head(20)
        .to_string(index=False)
    )

    negative_values.to_csv(
        REPORT_DIR / f"negative_estimate_values_{timestamp}.csv",
        index=False,
    )

    print("\nAll expert estimate values:")
    print(expert.describe().to_string())

    print(
        "\nNOTE: Negative values are treated as unavailable "
        "for comparison only. Their official meaning is "
        "not assumed or confirmed by this experiment."
    )


# ============================================================
# 5. ESTIMATE VS ACTUAL AGREEMENT
# ============================================================

def investigate_agreement(df, timestamp):

    print("\n" + "=" * 70)
    print("2. EXPERT ESTIMATE AGREEMENT")
    print("=" * 70)

    comparison = df[
        (df["expert_estimated_effort"] > 0)
        & (df["actual_effort"] > 0)
    ].copy()

    if comparison.empty:
        print("\nNo valid positive estimate/actual pairs.")
        return None

    comparison["difference"] = (
        comparison["expert_estimated_effort"]
        - comparison["actual_effort"]
    )

    comparison["absolute_error"] = (
        comparison["difference"].abs()
    )

    comparison["absolute_percentage_error"] = (
        comparison["absolute_error"]
        / comparison["actual_effort"]
        * 100
    )

    comparison["estimate_ratio"] = (
        comparison["expert_estimated_effort"]
        / comparison["actual_effort"]
    )

    comparison["direction"] = np.select(
        [
            comparison["difference"] > 0,
            comparison["difference"] < 0,
        ],
        [
            "Overestimated",
            "Underestimated",
        ],
        default="Exact",
    )

    total = len(comparison)

    print("\nValid positive pairs:", total)

    print(
        "\nSpearman correlation:",
        round(
            comparison[
                [
                    "expert_estimated_effort",
                    "actual_effort",
                ]
            ].corr(method="spearman").iloc[0, 1],
            4,
        ),
    )

    print(
        "Pearson correlation:",
        round(
            comparison[
                [
                    "expert_estimated_effort",
                    "actual_effort",
                ]
            ].corr(method="pearson").iloc[0, 1],
            4,
        ),
    )

    # Agreement thresholds use relative error against actual effort.

    thresholds = []

    for threshold in [20, 50, 100]:

        within = (
            comparison["absolute_percentage_error"]
            <= threshold
        )

        count = int(within.sum())

        percentage = count / total * 100

        thresholds.append({
            "threshold": f"Within ±{threshold}%",
            "records": count,
            "total": total,
            "percentage": round(percentage, 2),
        })

    thresholds_df = pd.DataFrame(thresholds)

    print("\nAgreement within relative error thresholds:")
    print(thresholds_df.to_string(index=False))

    print("\nEstimation direction:")

    direction_summary = (
        comparison["direction"]
        .value_counts()
        .rename_axis("direction")
        .reset_index(name="records")
    )

    direction_summary["percentage"] = (
        direction_summary["records"] / total * 100
    )

    print(direction_summary.to_string(index=False))

    print("\nRelative error distribution (%):")
    print(
        comparison["absolute_percentage_error"]
        .replace([np.inf, -np.inf], np.nan)
        .describe(
            percentiles=[0.25, 0.50, 0.75, 0.90, 0.95]
        )
        .to_string()
    )

    print("\nEstimate / actual ratio distribution:")
    print(
        comparison["estimate_ratio"]
        .replace([np.inf, -np.inf], np.nan)
        .describe(
            percentiles=[0.25, 0.50, 0.75, 0.90, 0.95]
        )
        .to_string()
    )

    print("\nMedian estimate / actual ratio:",
          round(comparison["estimate_ratio"].median(), 4))

    print("Mean absolute error (raw units):",
          round(comparison["absolute_error"].mean(), 4))

    print("Median absolute error (raw units):",
          round(comparison["absolute_error"].median(), 4))

    thresholds_df.to_csv(
        REPORT_DIR / f"agreement_thresholds_{timestamp}.csv",
        index=False,
    )

    direction_summary.to_csv(
        REPORT_DIR / f"estimation_direction_{timestamp}.csv",
        index=False,
    )

    columns = [
        "id",
        "project_key",
        "corpus",
        "actual_effort",
        "expert_estimated_effort",
        "difference",
        "absolute_error",
        "absolute_percentage_error",
        "estimate_ratio",
        "direction",
    ]

    comparison[columns].to_csv(
        REPORT_DIR / f"expert_actual_detailed_{timestamp}.csv",
        index=False,
    )

    return comparison


# ============================================================
# 6. AGREEMENT BY ACTUAL EFFORT RANGE
# ============================================================

def investigate_effort_ranges(comparison, timestamp):

    print("\n" + "=" * 70)
    print("3. AGREEMENT BY ACTUAL EFFORT RANGE")
    print("=" * 70)

    if comparison is None or comparison.empty:
        print("\nNo comparison data available.")
        return

    # These ranges assume raw effort is in seconds.
    # They are conditional until dataset units are verified.

    comparison = comparison.copy()

    comparison["actual_range_if_seconds"] = pd.cut(
        comparison["actual_effort"],
        bins=[
            0,
            3600,
            14400,
            28800,
            72000,
            360000,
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

    rows = []

    for effort_range, group in comparison.groupby(
        "actual_range_if_seconds",
        observed=False,
    ):

        if group.empty:
            continue

        total = len(group)

        row = {
            "actual_range_if_seconds": str(effort_range),
            "records": total,
            "median_actual_raw": group["actual_effort"].median(),
            "median_expert_raw": group[
                "expert_estimated_effort"
            ].median(),
            "median_ratio": group["estimate_ratio"].median(),
            "median_absolute_percentage_error": (
                group["absolute_percentage_error"].median()
            ),
            "mean_absolute_percentage_error": (
                group["absolute_percentage_error"].mean()
            ),
        }

        for threshold in [20, 50, 100]:

            row[f"within_{threshold}_percent"] = round(
                (
                    group["absolute_percentage_error"]
                    <= threshold
                ).mean() * 100,
                2,
            )

        rows.append(row)

    result = pd.DataFrame(rows)

    print(
        "\nNOTE: Hour-based group labels assume raw values "
        "are seconds; this unit has not yet been verified."
    )

    print("\nAgreement by effort range:")
    print(result.to_string(index=False))

    result.to_csv(
        REPORT_DIR / f"agreement_by_effort_range_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 7. PROJECT-WISE ESTIMATION BIAS
# ============================================================

def investigate_project_bias(comparison, timestamp):

    print("\n" + "=" * 70)
    print("4. PROJECT-WISE ESTIMATION BIAS")
    print("=" * 70)

    if comparison is None or comparison.empty:
        print("\nNo comparison data available.")
        return

    grouped = (
        comparison.groupby("project_key")
        .agg(
            records=("id", "count"),
            median_ratio=("estimate_ratio", "median"),
            mean_ratio=("estimate_ratio", "mean"),
            median_percentage_error=(
                "absolute_percentage_error",
                "median",
            ),
            mean_percentage_error=(
                "absolute_percentage_error",
                "mean",
            ),
            overestimated=(
                "direction",
                lambda values: (values == "Overestimated").sum(),
            ),
            underestimated=(
                "direction",
                lambda values: (values == "Underestimated").sum(),
            ),
        )
        .reset_index()
    )

    # Small groups are not reliable for judging project bias.
    reliable_groups = grouped[
        grouped["records"] >= 10
    ].copy()

    reliable_groups = reliable_groups.sort_values(
        "median_ratio",
        ascending=False,
    )

    print(
        "\nProjects with at least 10 valid estimate pairs:",
        len(reliable_groups),
    )

    print("\nMost overestimating project groups:")
    print(
        reliable_groups.head(15).to_string(index=False)
    )

    print("\nMost underestimating project groups:")
    print(
        reliable_groups.tail(15)
        .sort_values("median_ratio")
        .to_string(index=False)
    )

    grouped.to_csv(
        REPORT_DIR / f"project_estimation_bias_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 8. EXTREME AGREEMENT / DISAGREEMENT CASES
# ============================================================

def investigate_extremes(comparison, timestamp):

    print("\n" + "=" * 70)
    print("5. EXTREME ESTIMATION CASES")
    print("=" * 70)

    if comparison is None or comparison.empty:
        print("\nNo comparison data available.")
        return

    columns = [
        "id",
        "project_key",
        "actual_effort",
        "expert_estimated_effort",
        "absolute_percentage_error",
        "estimate_ratio",
        "direction",
        "corpus",
    ]

    worst = comparison.nlargest(
        50,
        "absolute_percentage_error",
    )[columns]

    best = comparison.nsmallest(
        50,
        "absolute_percentage_error",
    )[columns]

    print("\n50 largest relative-error cases:")
    print(worst.head(15).to_string(index=False))

    print("\n50 closest expert estimates:")
    print(best.head(15).to_string(index=False))

    worst.to_csv(
        REPORT_DIR / f"worst_expert_estimates_{timestamp}.csv",
        index=False,
    )

    best.to_csv(
        REPORT_DIR / f"best_expert_estimates_{timestamp}.csv",
        index=False,
    )


# ============================================================
# 9. MAIN
# ============================================================

def main():

    REPORT_DIR.mkdir(
        parents=True,
        exist_ok=True,
    )

    timestamp = datetime.now(
        timezone.utc
    ).strftime("%Y%m%d_%H%M%S")

    print("=" * 70)
    print("JOSSE EXPERT ESTIMATE RELIABILITY EXPERIMENT")
    print("=" * 70)

    print("\nDatabase:", DATABASE_PATH)
    print("Reports:", REPORT_DIR)

    connection = get_connection()

    try:
        df = load_data(connection)
    finally:
        connection.close()

    print("\nLoaded records:", len(df))

    investigate_sentinels(
        df,
        timestamp,
    )

    comparison = investigate_agreement(
        df,
        timestamp,
    )

    investigate_effort_ranges(
        comparison,
        timestamp,
    )

    investigate_project_bias(
        comparison,
        timestamp,
    )

    investigate_extremes(
        comparison,
        timestamp,
    )

    print("\n" + "=" * 70)
    print("EXPERIMENT COMPLETED")
    print("=" * 70)

    print("Reports folder:", REPORT_DIR)

    print("\nNo model was trained or modified.")
    print("No PostgreSQL database was accessed.")
    print("Original SQLite database was opened read-only.")


if __name__ == "__main__":
    main()
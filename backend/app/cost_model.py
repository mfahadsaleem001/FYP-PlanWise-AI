from pathlib import Path
from typing import Literal
import joblib
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.linear_model import Ridge
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, StandardScaler

BASE_DIR = Path(__file__).resolve().parent
ARTIFACT_PATH = BASE_DIR / "artifacts" / "cost_model.pkl"

COMPLEXITY_MULTIPLIER = {
    "Small": 1.0,
    "Medium": 1.4,
    "Large": 1.9,
}

ROLE_RATES_PKR = {
    "Junior": 1500.0,
    "Mid": 2500.0,
    "Senior": 4000.0,
}


def get_avg_developer_rate(team_size: int = 2) -> float:
    if team_size <= 2:
        return (ROLE_RATES_PKR["Junior"] + ROLE_RATES_PKR["Mid"]) / 2
    if team_size <= 5:
        return ROLE_RATES_PKR["Mid"]
    return (ROLE_RATES_PKR["Mid"] + ROLE_RATES_PKR["Senior"]) / 2


def default_training_dataframe() -> pd.DataFrame:
    rows = [
        (20.0, "Small", "Web", 50000.0),
        (35.0, "Small", "Mobile", 95000.0),
        (60.0, "Medium", "Web", 210000.0),
        (80.0, "Medium", "E-commerce", 295000.0),
        (110.0, "Medium", "Mobile", 390000.0),
        (140.0, "Medium", "AI", 520000.0),
        (180.0, "Large", "Web", 860000.0),
        (220.0, "Large", "E-commerce", 1080000.0),
        (260.0, "Large", "AI", 1340000.0),
        (300.0, "Large", "Mobile", 1480000.0),
    ]
    return pd.DataFrame(
        rows, columns=["effort_hours", "complexity", "project_type", "actual_cost"]
    )


def train_cost_model(df: pd.DataFrame | None = None) -> dict:
    train_df = df if df is not None and not df.empty else default_training_dataframe()
    ARTIFACT_PATH.parent.mkdir(parents=True, exist_ok=True)

    features = train_df[["effort_hours", "complexity", "project_type"]]
    target = train_df["actual_cost"]

    preprocessor = ColumnTransformer(
        transformers=[
            ("num", StandardScaler(), ["effort_hours"]),
            (
                "cat",
                OneHotEncoder(handle_unknown="ignore"),
                ["complexity", "project_type"],
            ),
        ]
    )

    pipeline = Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            ("regressor", Ridge(alpha=1.0)),
        ]
    )

    pipeline.fit(features, target)
    joblib.dump(pipeline, ARTIFACT_PATH)

    return {
        "status": "trained",
        "artifact_path": str(ARTIFACT_PATH),
        "samples": len(train_df),
    }


def predict_project_cost(
    effort_hours: float,
    complexity: Literal["Small", "Medium", "Large"],
    project_type: Literal["Web", "Mobile", "E-commerce", "AI"] = "Web",
    team_size: int = 2,
) -> dict:
    multiplier = COMPLEXITY_MULTIPLIER.get(complexity, 1.0)
    avg_rate = get_avg_developer_rate(team_size)
    formula_cost = effort_hours * avg_rate * multiplier

    if ARTIFACT_PATH.exists():
        model = joblib.load(ARTIFACT_PATH)
        sample_df = pd.DataFrame(
            [
                {
                    "effort_hours": effort_hours,
                    "complexity": complexity,
                    "project_type": project_type,
                }
            ]
        )
        ml_pred = float(model.predict(sample_df)[0])
        total_cost = round(max(0.0, (ml_pred * 0.65) + (formula_cost * 0.35)), 2)
    else:
        total_cost = round(max(0.0, formula_cost), 2)

    cost_per_hour = round(total_cost / effort_hours, 2) if effort_hours > 0 else 0.0

    breakdown = {
        "development": round(total_cost * 0.60, 2),
        "testing": round(total_cost * 0.20, 2),
        "ui_ux": round(total_cost * 0.15, 2),
        "management": round(total_cost * 0.05, 2),
    }

    return {
        "total_cost_pkr": total_cost,
        "cost_per_hour": cost_per_hour,
        "breakdown": breakdown,
    }
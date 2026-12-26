from pathlib import Path
from typing import Literal
import joblib
import numpy as np
import pandas as pd
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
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


def _build_pipeline() -> Pipeline:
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
    return Pipeline(
        steps=[
            ("preprocessor", preprocessor),
            (
                "regressor",
                HistGradientBoostingRegressor(
                    max_iter=300,
                    learning_rate=0.05,
                    max_leaf_nodes=31,
                    min_samples_leaf=20,
                    random_state=42,
                ),
            ),
        ]
    )


def train_cost_model(df: pd.DataFrame | None = None) -> dict:
    train_df = df.copy() if df is not None and not df.empty else default_training_dataframe()
    ARTIFACT_PATH.parent.mkdir(parents=True, exist_ok=True)

    features = train_df[["effort_hours", "complexity", "project_type"]].copy()
    features["effort_hours"] = pd.to_numeric(features["effort_hours"], errors="coerce").fillna(0.0)
    features["complexity"] = features["complexity"].fillna("Medium").astype(str)
    features["project_type"] = features["project_type"].fillna("Web").astype(str)

    y_raw = pd.to_numeric(train_df["actual_cost"], errors="coerce").clip(lower=1.0).to_numpy()
    y_log = np.log1p(y_raw)

    metrics = {
        "training_rows": len(train_df),
        "testing_rows": 0,
        "r2": None,
        "mae_pkr": None,
        "rmse_pkr": None,
        "log_r2": None,
    }

    if len(train_df) >= 50:
        X_train, X_test, y_train_log, y_test_log, _, y_test_raw = train_test_split(
            features, y_log, y_raw, test_size=0.2, random_state=42
        )
        eval_pipe = _build_pipeline()
        eval_pipe.fit(X_train, y_train_log)
        pred_log = eval_pipe.predict(X_test)
        pred_raw = np.maximum(0.0, np.expm1(pred_log))

        metrics["training_rows"] = len(X_train)
        metrics["testing_rows"] = len(X_test)
        metrics["log_r2"] = round(float(r2_score(y_test_log, pred_log)), 6)
        metrics["r2"] = round(float(r2_score(y_test_raw, pred_raw)), 6)
        metrics["mae_pkr"] = round(float(mean_absolute_error(y_test_raw, pred_raw)), 2)
        metrics["rmse_pkr"] = round(float(np.sqrt(mean_squared_error(y_test_raw, pred_raw))), 2)

    final_pipe = _build_pipeline()
    final_pipe.fit(features, y_log)

    bundle = {
        "pipeline": final_pipe,
        "target_transform": "log1p",
        "metrics": metrics,
    }
    joblib.dump(bundle, ARTIFACT_PATH)

    return {
        "status": "trained",
        "artifact_path": str(ARTIFACT_PATH),
        "samples": len(train_df),
        **metrics,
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
        loaded = joblib.load(ARTIFACT_PATH)
        sample_df = pd.DataFrame(
            [
                {
                    "effort_hours": float(effort_hours),
                    "complexity": str(complexity),
                    "project_type": str(project_type),
                }
            ]
        )
        if isinstance(loaded, dict) and "pipeline" in loaded:
            pred = float(loaded["pipeline"].predict(sample_df)[0])
            ml_pred = float(np.expm1(pred)) if loaded.get("target_transform") == "log1p" else pred
        else:
            ml_pred = float(loaded.predict(sample_df)[0])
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

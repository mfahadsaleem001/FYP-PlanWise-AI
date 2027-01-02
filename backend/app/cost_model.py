from pathlib import Path
from decimal import Decimal, ROUND_HALF_UP
from functools import lru_cache
import os
import hashlib
import json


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

from app.services.project_profile import project_category, allocation_weights
def allocate_cost(total, category="Other", description="", tasks=None):
    """Allocate in paisa, using actual task hours when available."""
    weights = allocation_weights(category, description, tasks, POLICY["allocation_pct"])
    cents = int((Decimal(str(total))*100).to_integral_value(rounding=ROUND_HALF_UP))
    quotas = {k: cents * w / sum(weights.values()) for k,w in weights.items()}
    parts = {k: int(q) for k,q in quotas.items()}
    for key in sorted(quotas, key=lambda k: quotas[k]-parts[k], reverse=True)[:cents-sum(parts.values())]:
        parts[key] += 1
    return {k: n / 100 for k,n in parts.items()}


@lru_cache(maxsize=1)
def _pricing_model(path, version):
    with path.open("rb") as source:
        digest = hashlib.sha256(source.read()).hexdigest()
        source.seek(0)
        model = joblib.load(source)
    ranges = model.get("ranges", {}) if isinstance(model, dict) else {}
    # Old models predate coverage metadata. Only trust matching exports.
    sidecar = Path(__file__).with_name("cost_coverage.json")
    if not ranges and sidecar.is_file():
        metadata = json.loads(sidecar.read_text(encoding="utf8"))
        if metadata["sha256"] == digest:
            ranges = metadata["ranges"]
    return model, ranges, digest

BASE_DIR = Path(__file__).resolve().parent
ARTIFACT_PATH = BASE_DIR / "artifacts" / "cost_model.pkl"

POLICY = json.loads(Path(os.getenv("PLANWISE_PRICING_POLICY", BASE_DIR / "pricing_policy.json")).read_text(encoding="utf-8-sig"))
COMPLEXITY_MULTIPLIER = POLICY["scope_multiplier"]
ROLE_RATES_PKR = POLICY["role_rates_pkr"]


def get_avg_developer_rate(team_size: int = 2) -> float:
    for band in POLICY["rate_bands"]:
        if band["through"] is None or team_size <= band["through"]:
            return float(np.mean([ROLE_RATES_PKR[r] for r in band["roles"]]))
    raise ValueError("No rate band for team")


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
    if df is None or df.empty:
        raise ValueError("Historical pricing records are required")
    train_df = df[["effort_hours", "complexity", "project_type", "actual_cost"]].copy()
    train_df = train_df.dropna().drop_duplicates()
    if train_df.empty:
        raise ValueError("No complete pricing rows")
    ARTIFACT_PATH.parent.mkdir(parents=True, exist_ok=True)

    features = train_df[["effort_hours", "complexity", "project_type"]].copy()
    features["effort_hours"] = pd.to_numeric(features["effort_hours"], errors="coerce").fillna(0.0)
    features["complexity"] = features["complexity"].fillna("Medium").astype(str)
    features["project_type"] = features["project_type"].fillna("Other").map(project_category)

    y_raw = pd.to_numeric(train_df["actual_cost"], errors="coerce").to_numpy()
    if (not np.isfinite(features["effort_hours"]).all() or (features["effort_hours"] <= 0).any()
            or not np.isfinite(y_raw).all() or (y_raw <= 0).any()):
        raise ValueError("Training requires positive finite effort and cost")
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
        "ranges": {str(k): [float(v.min()), float(v.max())]
                   for k, v in features.groupby("project_type")["effort_hours"]},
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
    project_type: str = "Other",
    team_size: int = 2,
    description: str = "",
    task_estimates=None,
) -> dict:
    project_type = project_category(project_type)
    if not np.isfinite(effort_hours) or effort_hours <= 0 or team_size < 1:
        raise ValueError("Invalid pricing inputs")
    weight = float(os.getenv("PLANWISE_COST_MODEL_WEIGHT", str(POLICY["model_weight"])))
    if not 0 <= weight <= 1:
        raise ValueError("Cost model weight must be between zero and one")
    multiplier = COMPLEXITY_MULTIPLIER[complexity]
    avg_rate = float(os.getenv("PLANWISE_HOURLY_PKR", str(get_avg_developer_rate(team_size))))
    if not np.isfinite(avg_rate) or avg_rate <= 0:
        raise ValueError("Invalid PKR rate")
    formula_cost = effort_hours * avg_rate * multiplier

    bounds = None
    if ARTIFACT_PATH.exists() and weight:
        loaded, ranges, digest = _pricing_model(ARTIFACT_PATH, ARTIFACT_PATH.stat().st_mtime_ns)
        bounds = ranges.get(project_type)
    if bounds and bounds[0] <= effort_hours <= bounds[1]:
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
        if not np.isfinite(ml_pred) or ml_pred <= 0:
            raise ValueError("Invalid cost model prediction")
    else:
        weight, ml_pred = 0, 0
    total_cost = float(Decimal(str(weight * ml_pred + (1 - weight) * formula_cost)).quantize(
        Decimal("0.01"), rounding=ROUND_HALF_UP))
    if total_cost <= 0:
        raise ValueError("Invalid quote")
    return {
        "total_cost_pkr": total_cost,
        "cost_per_hour": round(total_cost / effort_hours, 2),
        "pricing_hours": effort_hours,
        "model_weight": weight,
        "model_prediction_pkr": round(ml_pred, 2) if weight else None,
        "model_sha256": digest if weight else None,
        "training_range_hours": bounds,
        "pricing_basis": "model_and_rates" if weight else "rates_only",
        "rate_pkr": avg_rate,
        "scope_multiplier": multiplier,
        "breakdown": allocate_cost(total_cost, project_type, description, task_estimates),
        "allocation_method": "task_policy_v1",
        "pricing_category": project_type,
        "tentative": True,
    }

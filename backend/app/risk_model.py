from pathlib import Path
from typing import Dict, List, Tuple
import re
import joblib
import numpy as np
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import accuracy_score
from sklearn.model_selection import train_test_split

MODEL_PATH = Path(__file__).resolve().parent / "artifacts" / "risk_rf_model.joblib"

TECH_SCORES: Dict[str, int] = {
    "web": 20,
    "desktop": 30,
    "mobile": 40,
    "e-commerce": 50,
    "ecommerce": 50,
    "ai/ml": 90,
    "ai": 90,
    "ml": 90,
    "blockchain": 95,
}

COMPLEXITY_SCORES: Dict[str, int] = {
    "low": 10,
    "medium": 50,
    "high": 90,
}


def _features_score(features_count: int) -> int:
    if features_count <= 15:
        return 10
    if features_count <= 30:
        return 30
    if features_count <= 50:
        return 60
    return 90


def _deadline_score(deadline_days: float, estimated_days: float) -> int:
    if estimated_days is None:
        return 90
    if deadline_days <= 0 or estimated_days <= 0:
        raise ValueError("Working days must be positive")
    ratio = deadline_days / estimated_days
    if ratio >= 1.0:
        return 10
    if ratio >= 0.7:
        return 50
    return 90


def requirement_clarity(description, features_count):
    patterns = {
        "auth/roles": r"\b(auth\w*|permissions?|roles?|rbac|login|access control|maker.checker|sign.in)\b",
        "data flows": r"\b(import\w*|export\w*|ingest\w*|normaliz\w*|sync\w*|upload\w*|reconcil\w*|transform\w*|store\w*|read|write|tracking)\b",
        "integrations": r"\b(apis?|webhooks?|erp|csv|integrat\w*|stripe|sso|external|barcode|oauth\w*)\b",
        "acceptance criteria": r"\b(acceptance|must|shall|reject\w*|within|at least|no duplicates|given.+when.+then|validate\w*|expected)\b",
    }
    missing = [k for k,v in patterns.items() if not re.search(v, description or "", re.I)]
    score = [0,10,35,60,85][len(missing)]
    if features_count and features_count > 0:
        score = max(0, score-10)
    return {"score":score, "missing":missing, "matched":4-len(missing)}


def calculate_weighted_risk(
    complexity: str,
    features_count: int,
    tech_type: str,
    deadline_days: float,
    estimated_days: float,
    description: str,
) -> Dict:
    c_score = COMPLEXITY_SCORES.get((complexity or "medium").strip().lower(), 50)
    f_score = _features_score(int(features_count))
    t_score = TECH_SCORES.get((tech_type or "web").strip().lower(), 40)
    d_score = _deadline_score(float(deadline_days), estimated_days)
    clarity = requirement_clarity(description, features_count)
    cl_score = clarity["score"]

    weighted_score = round(
        c_score * 0.30
        + f_score * 0.25
        + t_score * 0.20
        + d_score * 0.15
        + cl_score * 0.10
    )
    weighted_score = max(0, min(100, weighted_score))

    if weighted_score <= 30:
        level = "Low"
    elif weighted_score <= 65:
        level = "Medium"
    else:
        level = "High"

    reasons: List[str] = []
    mitigations: List[str] = []

    if c_score >= 90:
        reasons.append("High project complexity increases architecture and QA risk.")
        mitigations.append("Break delivery into milestone phases with architecture review.")
    if f_score >= 60:
        reasons.append(f"Large feature scope ({features_count} features) raises scope-creep risk.")
        mitigations.append("Freeze MVP features first and move extras to Phase 2.")
    if t_score >= 90:
        reasons.append(f"High technical difficulty stack ({tech_type}).")
        mitigations.append("Assign a senior specialist and run an early technical spike.")
    if estimated_days is not None and estimated_days > deadline_days:
        reasons.append(f"Schedule pressure: {estimated_days:g} working days needed, {deadline_days:g} available.")
        mitigations.append("Extend the deadline, reduce scope or increase available capacity.")
    if cl_score >= 25:
        missing = ", ".join(clarity["missing"])
        reasons.append(f"Specify missing requirements: {missing}.")
        mitigations.append(f"Document {missing} or confirm they are out of scope.")

    if not reasons:
        reasons.append("No major delivery risks identified.")
        mitigations.append("Proceed with standard sprint tracking and assignment rules.")

    assignment_policy = (
        "Assign to Senior Employee Only"
        if level == "High"
        else "Senior or Mid-Level Employee (after clarification)"
        if level == "Medium"
        else "Standard assignment eligible"
    )

    return {
        "risk_score": weighted_score,
        "clarity": clarity,
        "risk_level": level,
        "breakdown": {
            "complexity": {"score": c_score, "weight": 0.30},
            "features": {"score": f_score, "weight": 0.25},
            "tech_difficulty": {"score": t_score, "weight": 0.20},
            "deadline_pressure": {"score": d_score, "weight": 0.15},
            "requirement_clarity": {"score": cl_score, "weight": 0.10},
        },
        "reasons": reasons,
        "mitigations": mitigations,
        "assignment_policy": assignment_policy,
        "feature_vector": [c_score, f_score, t_score, d_score, cl_score],
    }


def _generate_training_dataset(n_samples: int = 1200, seed: int = 42):
    rng = np.random.default_rng(seed)
    c_vals = rng.choice([10, 50, 90], size=n_samples, p=[0.30, 0.45, 0.25])
    f_vals = rng.choice([10, 30, 60, 90], size=n_samples, p=[0.25, 0.35, 0.25, 0.15])
    t_vals = rng.choice([20, 30, 40, 50, 90, 95], size=n_samples)
    d_vals = rng.choice([10, 50, 90], size=n_samples, p=[0.40, 0.35, 0.25])
    cl_vals = rng.choice([10, 40, 85], size=n_samples, p=[0.35, 0.40, 0.25])

    X = np.column_stack([c_vals, f_vals, t_vals, d_vals, cl_vals])
    scores = (
        c_vals * 0.30
        + f_vals * 0.25
        + t_vals * 0.20
        + d_vals * 0.15
        + cl_vals * 0.10
    )
    y = np.where(scores <= 30, 0, np.where(scores <= 65, 1, 2))
    return X, y


def train_risk_model(n_samples: int = 1200, test_size: float = 0.2) -> Dict:
    if not 0.05 <= test_size <= 0.40:
        raise ValueError("test_size must be between 0.05 and 0.40.")
    X, y = _generate_training_dataset(n_samples=n_samples)
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=test_size, random_state=42, stratify=y
    )

    clf = RandomForestClassifier(
        n_estimators=200,
        max_depth=10,
        random_state=42,
    )
    clf.fit(X_train, y_train)
    acc = round(float(accuracy_score(y_test, clf.predict(X_test))) * 100, 1)

    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, MODEL_PATH)

    return {
        "model_name": "Risk Classification Model",
        "algorithm": "Random Forest",
        "accuracy": f"{acc}%",
        "samples": n_samples,
        "artifact_path": str(MODEL_PATH),
    }




FULL_PIPELINE_PATH = Path(__file__).resolve().parent / "artifacts" / "risk_full_pipeline.joblib"


def _payload_to_full_frame(payload: Dict):
    import pandas as pd

    if not FULL_PIPELINE_PATH.exists():
        return None

    bundle = joblib.load(FULL_PIPELINE_PATH)
    pipe = bundle.get("pipeline")
    feature_cols = bundle.get("feature_columns") or []
    if pipe is None or not feature_cols:
        return None

    complexity = str(payload.get("complexity") or payload.get("complexity_level") or "Medium").strip()
    tech_type = str(payload.get("tech_type") or payload.get("project_type") or "Web").strip()
    features_count = float(payload.get("features_count") or payload.get("team_size") or 20.0)
    est_days = float(payload.get("estimated_days") or 30.0)
    deadline_days = float(payload.get("deadline_days") or est_days or 30.0)

    ratio = deadline_days / est_days
    schedule_pressure = round(max(0.0, min(1.0, 1.0 - ratio)), 2)

    row = {col: None for col in feature_cols}
    defaults = {
        "Project_Type": tech_type,
        "Complexity_Level": complexity,
        "Complexity_Score": float(COMPLEXITY_SCORES.get(complexity.lower(), 50)) / 10.0,
        "Team_Size": float(payload.get("team_size") or 1),
        "Estimated_Timeline_Months": est_days / 22.0,
        "Stakeholder_Count": float(payload.get("stakeholder_count") or 6.0),
        "Requirement_Stability": str(payload.get("requirement_stability") or "Moderate"),
        "Schedule_Pressure": schedule_pressure,
        "Project_Budget_USD": float(payload.get("budget_usd") or max(50000.0, features_count * 6000.0)),
        "Budget_Utilization_Rate": float(payload.get("budget_utilization_rate") or 0.55),
        "Historical_Risk_Incidents": float(payload.get("historical_risk_incidents") or 1.0),
        "Technical_Debt_Level": float(payload.get("technical_debt_level") or 3.5),
        "Integration_Complexity": float(payload.get("integration_complexity") or 3.5),
    }
    for k, v in defaults.items():
        if k in row:
            row[k] = v

    for k, v in payload.items():
        if k in row and v is not None:
            row[k] = v

    return pipe, pd.DataFrame([row], columns=feature_cols)


def predict_risk(payload: Dict) -> Dict:
    result = calculate_weighted_risk(
        complexity=payload.get("complexity", "Medium"),
        features_count=payload.get("features_count", 15),
        tech_type=payload.get("tech_type", "Web"),
        deadline_days=payload.get("deadline_days", 30),
        estimated_days=payload.get("estimated_days", 30),
        description=payload.get("description", ""),
    )

    bundle_data = _payload_to_full_frame(payload)
    if bundle_data is not None:
        pipe, frame = bundle_data
        probs = pipe.predict_proba(frame)[0]
        classes = list(getattr(pipe, "classes_", RISK_CLASSES))
        pred_idx = int(np.argmax(probs))
        pred_label = str(classes[pred_idx])
        raw_conf = float(probs[pred_idx]) * 100.0
        confidence = round(raw_conf, 1)

        prob_map = {name: 0.0 for name in RISK_CLASSES}
        for cls_name, val in zip(classes, probs):
            norm = _normalize_risk_label(cls_name) or str(cls_name)
            prob_map[norm] = round(float(val), 3)

        return {
            **result,
            "model_predicted_level": pred_label,
            "confidence": f"{confidence}%",
            "class_probabilities": prob_map,
            "model_engine": "risk_full_pipeline_hgb",
        }

    if not MODEL_PATH.exists():
        train_risk_model()

    clf = joblib.load(MODEL_PATH)
    vec = np.array([result["feature_vector"]], dtype=float)
    probs = clf.predict_proba(vec)[0]
    classes = getattr(clf, "classes_", list(range(len(probs))))
    label_names = [
        RISK_CLASSES[int(c)] if isinstance(c, (int, float)) or str(c).isdigit() else str(c)
        for c in classes
    ]
    pred_idx = int(np.argmax(probs))
    pred_label = label_names[pred_idx] if pred_idx < len(label_names) else "Medium"

    raw_conf = float(probs[pred_idx]) * 100.0
    confidence = round(raw_conf, 1)

    prob_map = {name: 0.0 for name in RISK_CLASSES}
    for name, val in zip(label_names, probs):
        prob_map[name] = round(float(val), 3)

    return {
        **result,
        "model_predicted_level": pred_label,
        "confidence": f"{confidence}%",
        "class_probabilities": prob_map,
        "model_engine": "risk_rf_fallback",
    }
    
def train_risk_model_from_records(records: list[dict], fallback_samples: int = 1200) -> dict:
    """
    Trains the Random Forest risk classifier on real project records if available,
    falling back to synthetic generation when records are empty.
    """
    if not records:
        return train_risk_model(n_samples=fallback_samples)

    X = []
    y = []

    for row in records:
        result = predict_risk(row)
        X.append(result["feature_vector"])
        y.append(LEVEL_TO_CLASS.get(result["risk_level"], 1))

    if len(set(y)) < 2:
        return train_risk_model(n_samples=fallback_samples)

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42
    )

    clf = RandomForestClassifier(
        n_estimators=180,
        max_depth=10,
        random_state=42,
        class_weight="balanced",
    )
    clf.fit(X_train, y_train)

    preds = clf.predict(X_test)
    acc = accuracy_score(y_test, preds) * 100.0

    ARTIFACT_DIR.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, ARTIFACT_PATH)

    return {
        "status": "trained_from_records",
        "model_name": "Risk Classification Model",
        "algorithm": "Random Forest",
        "accuracy": f"{acc:.1f}%",
        "samples": len(records),
        "artifact_path": str(ARTIFACT_PATH),
    }


RISK_CLASSES = ["Low", "Medium", "High", "Critical"]
RISK_CLASS_TO_INDEX = {name: idx for idx, name in enumerate(RISK_CLASSES)}


def _normalize_risk_label(value: object) -> str | None:
    if value is None:
        return None
    text = str(value).strip().lower()
    mapping = {
        "low": "Low",
        "medium": "Medium",
        "med": "Medium",
        "high": "High",
        "critical": "Critical",
        "crit": "Critical",
    }
    return mapping.get(text)


def _record_to_feature_vector(row: dict) -> list[float]:
    complexity = row.get("complexity_level") or row.get("complexity") or "Medium"
    tech_type = row.get("project_type") or row.get("tech_type") or "Web"
    team_size = float(row.get("team_size") or row.get("features_count") or 15.0)
    timeline = float(row.get("estimated_timeline_months") or row.get("estimated_days") or 6.0)
    comp_score = row.get("complexity_score")
    stakeholders = float(row.get("stakeholder_count") or 3.0)
    stability = str(row.get("requirement_stability") or "").strip().lower()

    if comp_score is not None:
        c_score = float(comp_score)
    else:
        c_score = float(COMPLEXITY_SCORES.get(str(complexity).strip().lower(), 50))

    stability_score = 20.0 if stability in ("stable", "high", "locked") else (50.0 if stability in ("moderate", "medium") else 80.0)
    return [
        c_score,
        float(_features_score(int(max(1, round(team_size))))),
        float(TECH_SCORES.get(str(tech_type).strip().lower(), 40)),
        float(min(100.0, max(10.0, timeline * 6.0))),
        float(min(100.0, max(10.0, (stakeholders * 12.0 + stability_score) / 2.0))),
    ]


def train_risk_model_from_records_4class(
    records: list[dict],
    test_size: float = 0.2,
    fallback_samples: int = 1200,
) -> dict:
    from sklearn.metrics import f1_score

    if not records:
        return train_risk_model(n_samples=fallback_samples)

    X: list[list[float]] = []
    y: list[int] = []

    for row in records:
        label = _normalize_risk_label(row.get("risk_level") or row.get("Risk_Level"))
        if label not in RISK_CLASS_TO_INDEX:
            continue
        X.append(_record_to_feature_vector(row))
        y.append(RISK_CLASS_TO_INDEX[label])

    unique_classes = sorted(set(y))
    if len(X) < 20 or len(unique_classes) < 2:
        raise ValueError("Insufficient valid labeled risk records in PostgreSQL to train 4-class model.")

    stratify_y = y if all(y.count(c) >= 2 for c in unique_classes) else None
    X_train, X_test, y_train, y_test = train_test_split(
        X,
        y,
        test_size=test_size,
        random_state=42,
        stratify=stratify_y,
    )

    clf = RandomForestClassifier(
        n_estimators=220,
        max_depth=14,
        random_state=42,
        class_weight="balanced_subsample",
        n_jobs=-1,
    )
    clf.fit(X_train, y_train)

    preds = clf.predict(X_test)
    acc_pct = round(float(accuracy_score(y_test, preds)) * 100.0, 2)
    macro_f1_pct = round(float(f1_score(y_test, preds, average="macro", zero_division=0)) * 100.0, 2)

    target_path = globals().get("ARTIFACT_PATH", MODEL_PATH)
    target_path = Path(target_path)
    target_path.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump(clf, target_path)

    return {
        "status": "trained_from_records",
        "model_name": "Risk Classification Model",
        "algorithm": "Random Forest",
        "classes": [RISK_CLASSES[int(c)] for c in clf.classes_],
        "accuracy_pct": acc_pct,
        "macro_f1": macro_f1_pct,
        "accuracy": f"{acc_pct:.1f}%",
        "samples": len(X),
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "artifact_path": str(target_path),
    }


def train_risk_full_pipeline_from_records(
    records: list[dict],
    test_size: float = 0.2,
) -> dict:
    import pandas as pd
    from sklearn.compose import ColumnTransformer
    from sklearn.ensemble import HistGradientBoostingClassifier
    from sklearn.impute import SimpleImputer
    from sklearn.metrics import accuracy_score, f1_score
    from sklearn.model_selection import train_test_split
    from sklearn.pipeline import Pipeline
    from sklearn.preprocessing import OrdinalEncoder

    rows: list[dict] = []
    labels: list[str] = []

    for r in records:
        raw_payload = r.get("raw_payload")
        if isinstance(raw_payload, str) and raw_payload.strip():
            try:
                data = json.loads(raw_payload)
            except Exception:
                data = {}
        elif isinstance(raw_payload, dict):
            data = dict(raw_payload)
        else:
            data = {}

        if not data:
            data = {
                "Project_Type": r.get("project_type") or "Web",
                "Complexity_Level": r.get("complexity_level") or "Medium",
                "Team_Size": r.get("team_size"),
                "Estimated_Timeline_Months": r.get("estimated_timeline_months"),
                "Complexity_Score": r.get("complexity_score"),
                "Stakeholder_Count": r.get("stakeholder_count"),
                "Requirement_Stability": r.get("requirement_stability"),
            }

        data.pop("Project_ID", None)
        data.pop("Risk_Level", None)

        norm_label = _normalize_risk_label(r.get("risk_level") or r.get("Risk_Level"))
        if norm_label not in RISK_CLASS_TO_INDEX:
            continue

        rows.append(data)
        labels.append(norm_label)

    if len(rows) < 20 or len(set(labels)) < 2:
        raise ValueError("Insufficient valid labeled risk records to train 4-class full pipeline.")

    df = pd.DataFrame(rows)
    y = np.array(labels)

    num_cols = df.select_dtypes(include=[np.number]).columns.tolist()
    cat_cols = [c for c in df.columns if c not in num_cols]

    stratify_y = y if all(list(y).count(c) >= 2 for c in set(y)) else None
    X_train, X_test, y_train, y_test = train_test_split(
        df, y, test_size=test_size, random_state=42, stratify=stratify_y
    )

    pre = ColumnTransformer([
        ("num", SimpleImputer(strategy="median"), num_cols),
        ("cat", Pipeline([
            ("imp", SimpleImputer(strategy="most_frequent")),
            ("ord", OrdinalEncoder(handle_unknown="use_encoded_value", unknown_value=-1)),
        ]), cat_cols),
    ])

    pipe = Pipeline([
        ("pre", pre),
        ("clf", HistGradientBoostingClassifier(
            max_iter=350,
            learning_rate=0.06,
            max_leaf_nodes=31,
            min_samples_leaf=20,
            random_state=42,
        )),
    ])

    pipe.fit(X_train, y_train)
    preds = pipe.predict(X_test)
    acc_pct = round(float(accuracy_score(y_test, preds)) * 100.0, 2)
    macro_f1_pct = round(float(f1_score(y_test, preds, average="macro", zero_division=0)) * 100.0, 2)

    FULL_PIPELINE_PATH.parent.mkdir(parents=True, exist_ok=True)
    joblib.dump({
        "pipeline": pipe,
        "feature_columns": list(df.columns),
        "num_cols": num_cols,
        "cat_cols": cat_cols,
        "model_name": "hgb_full",
        "accuracy_pct": acc_pct,
        "macro_f1": macro_f1_pct,
    }, FULL_PIPELINE_PATH)

    return {
        "status": "trained_full_pipeline",
        "model_name": "Risk Classification Model (HistGradientBoosting)",
        "algorithm": "HistGradientBoostingClassifier",
        "classes": RISK_CLASSES,
        "accuracy_pct": acc_pct,
        "macro_f1": macro_f1_pct,
        "accuracy": f"{acc_pct:.1f}%",
        "samples": len(df),
        "train_samples": len(X_train),
        "test_samples": len(X_test),
        "artifact_path": str(FULL_PIPELINE_PATH),
    }

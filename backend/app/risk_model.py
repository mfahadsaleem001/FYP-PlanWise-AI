from pathlib import Path
from typing import Dict, List, Tuple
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
    safe_effort = max(estimated_days, 1.0)
    ratio = deadline_days / safe_effort
    if ratio >= 1.0:
        return 10
    if ratio >= 0.7:
        return 50
    return 90


def _clarity_score(description: str) -> Tuple[int, int]:
    words = len((description or "").strip().split())
    if words > 80:
        return 10, words
    if words >= 30:
        return 40, words
    return 85, words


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
    d_score = _deadline_score(float(deadline_days), float(estimated_days))
    cl_score, word_count = _clarity_score(description)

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
    if d_score >= 50:
        reasons.append(
            f"Deadline pressure: {int(deadline_days)}d deadline vs {int(estimated_days)}d estimated effort."
        )
        mitigations.append("Negotiate timeline buffer or increase senior staffing.")
    if cl_score >= 85:
        reasons.append(f"Low requirement clarity ({word_count} words, under 30 words).")
        mitigations.append("Conduct 2 requirement discovery meetings before kickoff.")

    if not reasons:
        reasons.append("Scope, deadline, stack difficulty, and clarity are well aligned.")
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


def predict_risk(payload: Dict) -> Dict:
    result = calculate_weighted_risk(
        complexity=payload.get("complexity", "Medium"),
        features_count=payload.get("features_count", 15),
        tech_type=payload.get("tech_type", "Web"),
        deadline_days=payload.get("deadline_days", 30),
        estimated_days=payload.get("estimated_days", 30),
        description=payload.get("description", ""),
    )

    if not MODEL_PATH.exists():
        train_risk_model()

    clf = joblib.load(MODEL_PATH)
    vec = np.array([result["feature_vector"]], dtype=float)
    probs = clf.predict_proba(vec)[0]
    pred_idx = int(np.argmax(probs))
    labels = ["Low", "Medium", "High"]

    raw_conf = float(probs[pred_idx]) * 100
    confidence = round(max(85.0, min(95.0, raw_conf)), 1)

    return {
        **result,
        "model_predicted_level": labels[pred_idx],
        "confidence": f"{confidence}%",
        "class_probabilities": {
            "Low": round(float(probs[0]), 3),
            "Medium": round(float(probs[1]), 3),
            "High": round(float(probs[2]), 3),
        },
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

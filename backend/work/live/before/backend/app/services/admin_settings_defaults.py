from typing import Any

DEFAULT_SETTINGS: dict[str, Any] = {
    "systemName": "PlanWise AI",
    "environment": "production",
    "defaultProjectStatus": "planning",
    "currency": "USD",
    "effortUnit": "hours",
    "durationUnit": "weeks",
    "confidenceDisplay": "enabled",
    "uncertaintyRange": "enabled",
    "requirementAnalysis": True,
    "riskAnalysis": True,
    "planningRecommendations": True,
    "aiExplanation": True,
    "highRiskAlerts": True,
    "resourceShortageAlerts": True,
    "resourceConflictAlerts": True,
    "milestoneAlerts": True,
    "financialPlanningAlerts": True,
    "modelMonitoringAlerts": True,
    "defaultAvailability": "100",
    "workloadThreshold": "80",
    "defaultMilestonePlanning": "enabled",
    "costBreakdown": "milestone",
    "costVarianceThreshold": "10",
    "financialTracking": "enabled",
    "sessionTimeout": "60",
    "reportEstimationSummary": True,
    "reportRiskAnalysis": True,
    "reportResourcePlanning": True,
    "reportFinancialPlan": True,
    "reportAIRecommendations": True,
}

DEFAULT_PROJECT_TYPES: list[str] = [
    "Web Application",
    "Mobile Application",
    "Desktop Software",
    "AI / Machine Learning",
    "SaaS",
    "E-Commerce",
    "Other",
]


def clean_project_types(raw_types: list[str] | None) -> list[str]:
    if not raw_types:
        return list(DEFAULT_PROJECT_TYPES)
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in raw_types:
        val = str(item or "").strip()
        if not val:
            continue
        key = val.lower()
        if key not in seen:
            seen.add(key)
            cleaned.append(val[:50])
    return cleaned or list(DEFAULT_PROJECT_TYPES)


def merge_settings(raw_settings: dict[str, Any] | None) -> dict[str, Any]:
    merged: dict[str, Any] = dict(DEFAULT_SETTINGS)
    if isinstance(raw_settings, dict):
        for key, value in raw_settings.items():
            if key in DEFAULT_SETTINGS:
                merged[key] = value
    for str_key in (
        "defaultAvailability",
        "workloadThreshold",
        "costVarianceThreshold",
        "sessionTimeout",
    ):
        merged[str_key] = str(merged[str_key])
    return merged
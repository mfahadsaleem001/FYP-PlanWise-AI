"""Project planning derived from immutable task predictions and current assignments."""
import re
from decimal import Decimal, ROUND_CEILING

from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select

from app.models.employee import Employee
from app.models.project_employee_assignment import ProjectEmployeeAssignment as Assignment
from app.models.user import User
from app.services.project_profile import project_category, suggestions, clean_description
from app.cost_model import predict_project_cost, allocate_cost
from app.risk_model import calculate_weighted_risk, predict_risk


class Schedule(BaseModel):
    task_count: int
    utilization_pct: float
    reserve_pct: float
    planning_hours: float
    raw_hours: float = Field(gt=0, description="Model hours for one representative task")
    estimated_hours: float = Field(gt=0, description="Project labor hours before schedule reserve")
    person_days: float = Field(gt=0, description="Eight person-hours per person-day")
    estimated_days: int | None = Field(description="Working days, null if assigned capacity is zero")
    available_days: int | None
    capacity_hours_per_day: float
    planned_team: int
    assigned_team: int
    available_team: int
    recommended_team: int | None
    tentative: bool
    schedule_pressure: bool
    schedule_flags: list[str]
    missing_roles: list[str]


class TeamSlot(BaseModel):
    role: str
    count: int = Field(gt=0)


class EstimateResult(Schedule):
    minimum_team: int | None
    team_plan: list[TeamSlot]
    model_config = ConfigDict(extra="allow")
    risk: dict
    review_risks: list[str]
    recommendations: list[str]
    cost: dict
    scope: str
    cost_category: str


class EstimateResponse(BaseModel):
    id: int
    result: EstimateResult


def assigned_teams(db, project_ids):
    teams = {}
    if not project_ids:
        return teams
    rows = db.execute(select(Assignment, Employee, User)
                      .select_from(Assignment).join(Employee, Employee.id == Assignment.employee_id)
                      .join(User, User.id == Employee.user_id)
                      .where(Assignment.project_id.in_(project_ids)).order_by(Assignment.id))
    for assignment, emp, user in rows:
        available = user.status == "active" and emp.availability_status.lower() in ("available", "active", "partially_available", "partially available")
        teams.setdefault(assignment.project_id, []).append(dict(
            name=user.name, role=emp.job_title, skills=emp.skills or [],
            weekly_hours=emp.capacity_hours if available else 0))
    return teams


def roles_for(category, scope, context=""):
    """Specialist coverage, independent of assigned staff and the staffing budget."""
    text = context.casefold()
    roles = {}
    mobile = category == "Mobile" or re.search(r"\b(android|ios|mobile app)\b", text)
    desktop = category == "Desktop" or "desktop" in text
    api_only = re.search(r"\b(api only|backend api|backend only|headless)\b", text)
    ui = re.search(r"\b(front[ -]?end|web ui|dashboard(?! apis?\b)|web portal|user interface)\b", text)
    if ui or (not mobile and not desktop and not api_only and category in ("Web", "E-commerce", "SaaS")):
        roles["Frontend developer"] = r"front[ -]?end|full[ -]?stack|react|angular|vue"
    if mobile:
        roles["Mobile developer"] = r"mobile|android|ios\b|flutter|react native"
    if desktop:
        roles["Desktop developer"] = r"desktop|wpf|electron|qt\b"
    if not desktop or re.search(r"\b(api|server|cloud|sync)\b", text):
        roles["Backend developer"] = r"back[ -]?end|full[ -]?stack|python|java\b|node\.?js|fastapi|^developer$"
    if category == "AI" or re.search(r"\b(ml|machine learning|anomaly detection)\b", text):
        roles["ML engineer"] = r"\b(ai|ml)\b|data scientist|machine learning|pytorch|tensorflow"
    if re.search(r"\b(etl|data pipeline|data warehouse|stream processing)\b", text):
        roles["Data engineer"] = r"data engineer|etl|spark|data pipeline"
    roles["QA engineer"] = r"\bqa\b|test|quality assurance"
    if re.search(r"\b(kubernetes|ci/cd|infrastructure as code)\b", text):
        roles["DevOps engineer"] = r"devops|sre\b|kubernetes|ci/cd"
    return roles


def staffing(roles, minimum):
    # Allocate one slot per specialty. Extra slots rotate through delivery roles.
    # A slot can be part-time. It does not change planned capacity or quoted cost.
    counts = dict.fromkeys(roles, 1)
    extra = max(0, minimum - len(counts))
    pool = [r for r in roles if r != "DevOps engineer"]
    if pool:
        each, remainder = divmod(extra, len(pool))
        for i, role in enumerate(pool):
            counts[role] += each + (i < remainder)
    return [{"role": role, "count": n} for role, n in counts.items()]


def schedule(raw_hours, features, team, deadline, members=(), roles=None, *, tasks=None, utilization_pct=100, reserve_pct=0, task_estimates=None):
    raw = Decimal(str(raw_hours))
    if not raw.is_finite() or raw <= 0 or min(features, team) < 1 or (deadline is not None and deadline < 1):
        raise ValueError("Effort, feature count, team and deadline must be positive")
    count = features if tasks is None else tasks
    if count < 1 or not 0 < utilization_pct <= 100 or not 0 <= reserve_pct <= 100:
        raise ValueError("Invalid planning assumptions")
    if task_estimates:
        count = len(task_estimates)
        durations = [Decimal(str(row["hours"])) for row in task_estimates]
        if any(not h.is_finite() or h <= 0 for h in durations):
            raise ValueError("Task estimates must be positive")
        hours = sum(durations)
    else:
        hours = raw * count
    load = hours * (1 + Decimal(str(reserve_pct)) / 100)
    utilization = Decimal(str(utilization_pct)) / 100
    available = [m for m in members if m["weekly_hours"] > 0]
    daily = (sum((Decimal(str(m["weekly_hours"])) for m in available), Decimal(0)) / 5
             if members else Decimal(8 * team))
    daily *= utilization
    days = int((load / daily).to_integral_value(rounding=ROUND_CEILING)) if daily else None
    missing = [label for label, pattern in (roles or {}).items() if not any(
        re.search(pattern, " ".join([m["role"], *m.get("skills", [])]), re.I) for m in available)]
    flags = []
    if not members:
        flags.append("unassigned")
    elif not available:
        flags.append("no_capacity")
    elif len(available) < team:
        flags.append("understaffed")
    if missing and members:
        flags.append("role_gap")
    if deadline is not None and days is not None and days > deadline:
        flags.append("over_deadline")
    elif deadline is not None and days is not None and load >= daily * deadline * Decimal("0.9"):
        flags.append("tight")
    return Schedule(task_count=count, utilization_pct=utilization_pct, reserve_pct=reserve_pct,
                    planning_hours=float(load), raw_hours=float(raw), estimated_hours=float(hours), person_days=float(hours / 8),
                    estimated_days=days, available_days=deadline, capacity_hours_per_day=float(daily),
                    planned_team=team, assigned_team=len(members), available_team=len(available),
                    recommended_team=int((load / (8 * deadline * utilization)).to_integral_value(rounding=ROUND_CEILING)) if deadline else None,
                    tentative=not members or bool(missing) or len(available) < team,
                    schedule_pressure=days is None or (deadline is not None and load >= daily * deadline * Decimal("0.9")),
                    schedule_flags=flags, missing_roles=missing).model_dump()


def project_result(inputs, saved, members=(), *, infer=False):
    # Legacy estimates stored task hours in "hours". Never multiply a project total twice.
    raw = saved.get("raw_hours", saved["hours"])
    category, scope = project_category(inputs["project_type"]), saved["scope"]
    context = " ".join([inputs["project_type"],inputs["description"], *inputs.get("work_items", [])])
    roles = roles_for(category, scope, context)
    plan = schedule(raw, inputs["features"], inputs["team"], inputs["deadline"], members, roles,
                    tasks=inputs.get("tasks"), utilization_pct=inputs.get("utilization_pct", 100),
                    reserve_pct=inputs.get("reserve_pct", 0), task_estimates=saved.get("effort", {}).get("task_estimates"))
    minimum = plan["recommended_team"]
    slots = staffing(roles, minimum or len(roles))
    plan.update(minimum_team=minimum, team_plan=slots, recommended_team=sum(row["count"] for row in slots))
    price_hours = plan["estimated_hours"]
    cost = saved.get("cost", {})
    tasks = saved.get("effort", {}).get("task_estimates")
    old_category = cost.get("pricing_category") or saved.get("cost_category")
    if cost.get("pricing_hours") != price_hours or old_category != category:
        prior = cost.get("total_cost_pkr")
        cost = predict_project_cost(price_hours, scope, category, inputs["team"],
                                    inputs["description"], tasks)
        if prior is not None and prior != cost["total_cost_pkr"]:
            saved = {"original_quote_pkr": prior, **saved}
    elif cost.get("allocation_method") != "task_policy_v1":
        # Refresh the workstream split without repricing a matching historical quote.
        cost = {**cost, "pricing_category": category, "tentative": True,
                "allocation_method": "task_policy_v1",
                "breakdown": allocate_cost(cost["total_cost_pkr"], category, inputs["description"], tasks)}
    payload = dict(complexity={"Small":"Low", "Medium":"Medium", "Large":"High"}[scope],
                   features_count=inputs["features"], tech_type=inputs["project_type"],
                   deadline_days=inputs["deadline"], estimated_days=plan["estimated_days"],
                   description=" ".join([inputs["description"], *inputs.get("work_items", [])]))
    if infer:
        risk = predict_risk({**payload, "team_size": inputs["team"]})
    else:
        risk = {**saved.get("risk", {}), **calculate_weighted_risk(**payload)}
    flags = plan["schedule_flags"]
    actions = {
        "unassigned": ("No team is assigned. Dates use planned capacity.", "Request a team assignment and confirm weekly availability."),
        "no_capacity": ("No assigned team member has available hours.", "Ask admin to allocate available staff before committing to a date."),
        "understaffed": ("Available staffing is below plan.", "Confirm staffing or reduce the next release scope."),
        "role_gap": ("Missing coverage for " + ", ".join(plan["missing_roles"]) + ".", "Request coverage for " + ", ".join(plan["missing_roles"]) + "."),
        "tight": ("At most 10% schedule reserve remains.", "Agree a delivery buffer before kickoff."),
    }
    if flags and risk["reasons"] == ["No major delivery risks identified."]:
        risk["reasons"], risk["mitigations"] = [], []
    for flag in flags:
        if flag in actions:
            reason, action = actions[flag]
            risk["reasons"].append(reason)
            risk["mitigations"].append(action)
    # Staffing adjustments are explicit and separate from the five weighted risk factors.
    penalty = sum({"unassigned":4,"understaffed":6,"role_gap":5,"no_capacity":12,"tight":3}.get(f,0) for f in flags)
    risk["capacity_penalty"] = penalty
    score = risk["risk_score"] = min(100, risk["risk_score"] + penalty)
    risk["risk_level"] = "High" if score > 65 else "Medium" if score > 30 else "Low"
    risk["assignment_policy"] = "Confirm coverage for " + ", ".join(roles) + "."
    if not members:
        plan["missing_roles"] = []
    return {**saved, **plan, "hours":plan["estimated_hours"], "days":plan["estimated_days"],
            "cost":cost, "pricing_hours":price_hours, "risk":risk, "review_risks":risk["reasons"],
            "recommendations":risk["mitigations"], "required_roles":list(roles),
            "cost_category":category, **suggestions(inputs), "planning_version":4}


def completed_indices(estimate, current):
    old = estimate.result["risk"]["mitigations"]
    keys = {old[i] if isinstance(i,int) and 0 <= i < len(old) else i for i in estimate.completed}
    return [i for i, text in enumerate(current["recommendations"]) if text in keys]

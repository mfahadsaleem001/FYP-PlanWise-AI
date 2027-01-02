"""Shared project taxonomy and transparent, editable planning heuristics."""
import re

ALIASES = (
    ("SaaS", r"saas|software as a service"),
    ("E-commerce", r"e[ -]?commerce|online store"),
    ("Desktop", r"desktop|windows app|macos app|native pc"),
    ("Mobile", r"mobile|ios|android"),
    ("AI", r"ai|ml|machine learning|artificial intelligence|data science"),
    ("Web", r"web|website|api|backend|frontend"),
)

# Defaults are suggestions only when the client hasn't specified a stack.
DEFAULTS = {
    "Web": (["React", "FastAPI", "PostgreSQL"], ["Web interface", "Application API", "Data store"]),
    "Desktop": (["Qt", "SQLite"], ["Desktop interface", "Local application logic", "Data store"]),
    "Mobile": (["Flutter", "SQLite"], ["Mobile interface", "Device services", "On-device storage"]),
    "AI": (["Python", "scikit-learn"], ["Data validation", "Feature pipeline", "Model evaluation", "Inference"]),
    "E-commerce": (["Storefront framework", "SQL database", "Payment gateway SDK"], ["Storefront", "Orders and inventory", "Payment reconciliation"]),
    "SaaS": (["TypeScript", "PostgreSQL"], ["Tenant-aware client", "Authorization service", "Tenant-isolated storage"]),
    "Other": (["Choose tools after confirming the target platform"], ["Input validation", "Business rules", "Output and storage"]),
}
TECH = re.compile(r"(?<![\w+])(?:C\+\+|C#|\.NET|ASP\.NET(?: Core)?|JavaScript|TypeScript|Java|Python|Ruby|PHP|Rust|GoLang|Kotlin|SwiftUI|Swift|Dart|Flutter|React Native|React(?:\.js)?|Vue(?:\.js)?|Angular|Node\.js|Next\.js|Express(?:\.js)?|FastAPI|Django|Laravel|Spring Boot|Flask|Qt|WPF|Electron|MySQL|PostgreSQL|SQL Server|SQLite|MongoDB|Firebase|Supabase|Redis|TensorFlow|PyTorch|scikit-learn|Unity)(?!\w)",re.I)


def project_category(value):
    normalized = re.sub(r"[_/.-]+", " ", (value or "").lower()).strip()
    for category, aliases in ALIASES:
        if re.search(r"\b(?:" + aliases + r")\b", normalized):
            return category
    return "Other"


def clean_description(value):
    """Repair sentence boundaries without breaking C++, version numbers or CamelCase names."""
    value = re.sub(r"(?<=[.!?])(?=[A-Z][a-z]+\b)(?!com\b)", " ", value or "")
    return re.sub(r"(?<=[a-z])(?=(?:The|An|When|If|Each|Users|Admins|Employees|It|This|Then|After|Before|They|We|Also)\s)", ". ", value)


def suggestions(inputs):
    category = project_category(inputs.get("project_type"))
    text = inputs.get("description") or ""
    default, flow = DEFAULTS[category]
    flow = flow.copy()
    chosen = inputs.get("technology") or inputs.get("technologies") or ""
    if isinstance(chosen, list):
        chosen = ", ".join(chosen)
    if not chosen:
        field = re.search(r"(?im)^\s*(?:technology|technologies|tech stack|stack)\s*:\s*([^\n;]+)", text)
        chosen = field.group(1) if field else ""
    tools = [v.strip() for v in re.split(r"[,;\n]+", chosen) if v.strip()]
    if not tools:
        tools = [m.group() for m in TECH.finditer(text) if not re.search(
            r"(?:avoid|without|no|not|instead of)\s+$", text[:m.start()], re.I)]
    tools = list({v.lower():v for v in tools}.values())
    if re.search(r"\b(usb|scanners?|sensors?|hardware|biometric|peripheral|serial port)\b", text, re.I):
        flow.insert(1, "Device driver / vendor SDK adapter")
    if re.search(r"\b(offline|local database|without internet)\b", text, re.I):
        flow[-1] = "Local persistence" if category == "Desktop" else flow[-1]
        if category not in ("Desktop", "Mobile"):
            flow.append("Offline storage")
    if tools:
        flow.append("Selected technologies: " + ", ".join(tools))
    return dict(technologies=tools or default, technologies_provided=bool(tools), architecture=flow)


def allocation_weights(category, description, tasks, policy):
    """Allocate estimated task hours across workstreams using policy weights, not observed costs."""
    weights = dict.fromkeys(policy, 0.0)
    items = tasks or [{"task": description, "hours": 1}]
    for task in items:
        text = task["task"].casefold()
        ui = bool(re.search(r"\b(ui|ux|screen\w*|design|dashboard|page\w*|layout|visual|wireframe\w*|frontend|interface|form\w*|responsive|accessibility|table|view)\b", text))
        integration = bool(re.search(r"\b(usb|scanner\w*|hardware|device\w*|sensor\w*|offline|integration\w*|payment\w*|security|testing|test\w*|qa|validation|sync|duplicate\w*)\b", text))
        backend = bool(re.search(r"\b(api|backend|pipeline|sql|database|migration|etl|server|algorithm|processing|mysql)\b", text))
        points = dict(policy)
        points["ui_ux"] *= 2 if ui else (0.2 if backend or integration or category in ("AI","Desktop") else 1)
        points["testing"] *= 2 if integration else 1
        points["development"] *= 1.3 if backend else 1
        if category in ("Mobile","E-commerce"):
            points["testing"] *= 1.2
        if category == "SaaS":
            points["management"] *= 1.5
        total = sum(points.values())
        for key in points:
            weights[key] += task["hours"] * points[key] / total
    return weights


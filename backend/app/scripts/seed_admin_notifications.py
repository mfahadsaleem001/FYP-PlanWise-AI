from app.database import SessionLocal
from app.services.admin_notifications import create_admin_notification

SAMPLES = [
    ("user", "New user registered", "analyst@planwise.ai joined the workspace."),
    ("project", "Project created", "Q1 Capacity Planner initialized."),
    ("resource", "Resource shortage", "ML Engineer allocation below threshold."),
    ("risk", "Schedule risk alert", "Milestone slippage probability exceeded 75%."),
    ("model", "Model check completed", "Estimation drift remained within bounds."),
]


def main() -> None:
    with SessionLocal() as db:
        for i in range(12):
            notif_type, title, desc = SAMPLES[i % len(SAMPLES)]
            create_admin_notification(
                db,
                notif_type=notif_type,
                title=f"{title} #{i + 1}",
                description=desc,
            )
        db.commit()
    print("Seeded 12 admin notifications.")


if __name__ == "__main__":
    main()
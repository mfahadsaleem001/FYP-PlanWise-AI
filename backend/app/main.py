from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.routes.auth import router as auth_router
from app.api.routes.health import router as health_router
from app.api.routes.admin_dashboard import router as admin_dashboard_router
from app.api.routes.admin_activity import router as admin_activity_router
from app.api.routes.admin_notifications import router as admin_notifications_router
from app.api.routes.project import router as project_router
from app.api.routes.employee_access import router as employee_access_router
from app.api.routes.employee_workspace import router as employee_workspace_router
from app.api.routes.employee import router as employee_router
from app.api.routes.admin_users import router as admin_users_router
from app.api.routes.project_requests import router as project_requests_router
from app.api.routes.project_messages import router as project_messages_router
from app.api.routes.admin_weekly_plans import router as admin_weekly_plans_router
from app.api.routes.admin_model_registry import router as admin_model_registry_router
from app.api.routes.admin_model_monitoring import (router as admin_model_monitoring_router, upload_router as admin_model_monitoring_upload_router)
from app.api.routes.risk import router as risk_router
from app.api.routes.cost import router as cost_router
from app.api.routes.effort import router as effort_router
from app.api.routes.model_training import router as model_training_router
from app.api.routes import admin_models
from app.api.routes import model_monitoring
from app.api.routes.admin_settings import router as admin_settings_router

from contextlib import asynccontextmanager
from app.core.config import settings
from app.api.routes.workspace import router as workspace_router
from app.services.training_guard import recover_interrupted_runs


@asynccontextmanager
async def lifespan(app: FastAPI):
    recover_interrupted_runs()
    yield


app = FastAPI(
    lifespan=lifespan,
    title="PlanWise AI API",
    description="Backend API for PlanWise AI",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        settings.frontend_url.rstrip("/"),
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(workspace_router)
app.include_router(health_router)
app.include_router(auth_router)
app.include_router(admin_dashboard_router)
app.include_router(admin_activity_router)
app.include_router(admin_notifications_router)
app.include_router(project_router)
app.include_router(employee_router)
app.include_router(employee_access_router)
app.include_router(employee_workspace_router)
app.include_router(admin_users_router)
app.include_router(project_requests_router)
app.include_router(project_messages_router)
app.include_router(admin_weekly_plans_router)
app.include_router(admin_model_registry_router)
app.include_router(admin_model_monitoring_router)
app.include_router(admin_model_monitoring_upload_router)
app.include_router(risk_router)
app.include_router(cost_router)
app.include_router(effort_router)
app.include_router(model_training_router)
app.include_router(admin_models.router)
app.include_router(model_monitoring.router)
app.include_router(admin_settings_router)

@app.get("/")
def root():
    return {
        "message": "PlanWise AI API is running"
    }

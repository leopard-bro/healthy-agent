"""Prometheus /metrics Exposition & Authenticated Observability Summary Endpoints (P2-1)."""
from __future__ import annotations

from fastapi import APIRouter, Depends
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.gateway.auth import get_current_user
from app.gateway.telemetry import telemetry
from app.models.database import get_db
from app.models.entities import User
from app.orchestrator.core import orchestrator_core

router = APIRouter(tags=["Observability & Metrics"])


@router.get("/metrics", response_class=PlainTextResponse)
def prometheus_metrics():
    """Standard Prometheus 0.0.4 scrape endpoint."""
    content = telemetry.render_prometheus(checkpointer_stats=orchestrator_core.checkpointer.stats())
    return PlainTextResponse(
        content=content,
        media_type="text/plain; version=0.0.4; charset=utf-8",
    )


@router.get("/api/metrics/summary")
def get_observability_summary(
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Structured observability summary for the frontend Monitoring & Trace Waterfall Dashboard."""
    patient_filter = user.linked_patient_id if user.role == "PATIENT" else None
    return telemetry.build_dashboard_summary(
        db=db,
        checkpointer_stats=orchestrator_core.checkpointer.stats(),
        patient_id_filter=patient_filter,
    )

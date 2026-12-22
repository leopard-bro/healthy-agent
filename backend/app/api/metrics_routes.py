"""Prometheus /metrics Exposition & Authenticated Observability Summary Endpoints (P2-1)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.gateway.auth import get_current_user, require_admin
from app.gateway.telemetry import telemetry
from app.models.database import get_db
from app.models.entities import SecurityAuditLog, User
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


@router.get("/api/metrics/audit-logs")
def list_security_audit_logs(
    event_type: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    _admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Admin-only query endpoint for persistent append-only security & governance audit logs (P3-4)."""
    stmt = select(SecurityAuditLog).order_by(SecurityAuditLog.created_at.desc(), SecurityAuditLog.id.desc())
    if event_type:
        stmt = stmt.where(SecurityAuditLog.event_type == event_type.strip().upper())
    if severity:
        stmt = stmt.where(SecurityAuditLog.severity == severity.strip().upper())
    rows = list(db.scalars(stmt.limit(limit)).all())
    return [
        {
            "id": r.id,
            "event_type": r.event_type,
            "actor": r.actor,
            "severity": r.severity,
            "client_ip": r.client_ip,
            "request_id": r.request_id,
            "detail": r.detail,
            "created_at": r.created_at.isoformat() if r.created_at else None,
        }
        for r in rows
    ]

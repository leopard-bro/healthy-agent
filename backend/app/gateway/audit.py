"""Persistent security & governance audit logger (stdout + SQLAlchemy security_audit_logs + Prometheus) (C05 / P3-4)."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

from app.gateway.telemetry import telemetry
from app.models.database import SessionLocal
from app.models.entities import SecurityAuditLog

logger = logging.getLogger("opencha.audit")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("[%(asctime)s] [AUDIT] %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)

_DEFAULT_SEVERITY = {
    "ACCOUNT_LOCKED": "HIGH",
    "RATE_LIMIT_EXCEEDED": "HIGH",
    "LOGIN_FAILED": "WARN",
    "SESSION_DELETED": "WARN",
    "TOOL_TOGGLE": "WARN",
    "REMOTE_TOOL_REGISTERED": "WARN",
    "MCP_TOOLS_DISCOVERED": "INFO",
    "LOGIN_SUCCESS": "INFO",
    "LOGOUT": "INFO",
}


def log_security_event(
    event_type: str,
    actor: str,
    detail: str,
    *,
    severity: str | None = None,
    client_ip: str | None = None,
    request_id: str | None = None,
) -> None:
    now = datetime.now(timezone.utc)
    sev = (severity or _DEFAULT_SEVERITY.get(event_type, "INFO")).upper()
    logger.info(
        "event=%s severity=%s actor=%s ip=%s req=%s ts=%s detail=%s",
        event_type,
        sev,
        actor,
        client_ip or "-",
        request_id or "-",
        now.isoformat(),
        detail,
    )
    telemetry.record_security_audit_event(event_type, sev)

    # Persist append-only audit row in an isolated short transaction (never breaks main request)
    db = SessionLocal()
    try:
        db.add(
            SecurityAuditLog(
                event_type=event_type[:64],
                actor=(actor or "anonymous")[:128],
                severity=sev[:16],
                client_ip=client_ip[:64] if client_ip else None,
                request_id=request_id[:64] if request_id else None,
                detail=detail or "",
                created_at=now,
            )
        )
        db.commit()
    except Exception as exc:
        db.rollback()
        logger.warning("Persistent security audit write skipped (%s): %s", event_type, type(exc).__name__)
    finally:
        db.close()

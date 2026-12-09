"""Explainability Execution Trace Query Endpoints with RBAC Isolation (UC_05 / QA_10 / QA_12)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.gateway.auth import assert_patient_access, get_current_user
from app.models.database import get_db
from app.models.entities import ExecutionTrace, User

router = APIRouter(prefix="/api/traces", tags=["Explainability Traces"])


def _serialize_trace(t: ExecutionTrace) -> dict:
    return {
        "trace_id": t.trace_id,
        "session_id": t.session_id,
        "patient_id": t.patient_id,
        "engine_mode": t.engine_mode,
        "sanitized_query": t.sanitized_query,
        "pii_summary": t.pii_summary,
        "intent_info": t.intent_info,
        "plan_dag": t.plan_dag,
        "tool_calls": t.tool_calls,
        "reflection": t.reflection,
        "total_latency_ms": t.total_latency_ms,
        "created_at": t.created_at.isoformat() if t.created_at else None,
    }


@router.get("")
def list_traces(
    patient_id: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    stmt = select(ExecutionTrace).order_by(ExecutionTrace.created_at.desc()).limit(limit)
    if user.role == "PATIENT":
        stmt = stmt.where(ExecutionTrace.patient_id == user.linked_patient_id)
    elif patient_id:
        assert_patient_access(user, patient_id)
        stmt = stmt.where(ExecutionTrace.patient_id == patient_id)
    rows = list(db.scalars(stmt).all())
    return [_serialize_trace(r) for r in rows]


@router.get("/{trace_id}")
def get_trace_detail(
    trace_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    trace = db.get(ExecutionTrace, trace_id)
    if not trace:
        raise HTTPException(status_code=404, detail="执行轨迹记录不存在")
    assert_patient_access(user, trace.patient_id)
    return _serialize_trace(trace)

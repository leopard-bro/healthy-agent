"""Personalized Health Evaluation Report Archive & On-Demand Generation Endpoints (UC_06)."""
from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.gateway.auth import assert_patient_access, get_current_user
from app.models.database import get_db
from app.models.entities import HealthReport, User
from app.models.schemas import ReportGenerateRequest
from app.orchestrator.core import orchestrator_core

router = APIRouter(prefix="/api/reports", tags=["Health Reports"])


def _serialize_report(r: HealthReport) -> dict:
    return {
        "id": r.id,
        "patient_id": r.patient_id,
        "period_days": r.period_days,
        "risk_level": r.risk_level,
        "health_score": r.health_score,
        "summary_metrics": r.summary_metrics,
        "markdown_content": r.markdown_content,
        "citations": r.citations or [],
        "follow_ups": r.follow_ups or [],
        "trace_id": r.trace_id,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    }


@router.get("")
def list_reports(
    patient_id: str = Query(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_patient_access(user, patient_id)
    stmt = (
        select(HealthReport)
        .where(HealthReport.patient_id == patient_id)
        .order_by(HealthReport.created_at.desc())
        .limit(20)
    )
    rows = list(db.scalars(stmt).all())
    return [_serialize_report(r) for r in rows]


@router.post("/generate")
async def generate_report(
    req: ReportGenerateRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_patient_access(user, req.patient_id)
    report_id = None
    trace_id = None
    async for evt in orchestrator_core.run_turn_stream(
        db=db,
        user=user,
        patient_id=req.patient_id,
        message=f"请为我生成一份近{req.period_days}天的个性化结构化健康评估报告",
    ):
        if evt["event"] == "final_answer":
            report_id = evt["data"].get("report_id")
            trace_id = evt["data"].get("trace_id")

    if report_id:
        rpt = db.get(HealthReport, report_id)
        if rpt:
            rpt.trace_id = trace_id
            db.add(rpt)
            db.commit()
            db.refresh(rpt)
            return _serialize_report(rpt)

    return {"message": "报告生成完成", "trace_id": trace_id}

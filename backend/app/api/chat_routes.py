"""Conversational Health Agent SSE Stream, HITL Interrupt Resume, & Session History Endpoints (UC_02 / UC_05)."""
from __future__ import annotations

import json

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.gateway.audit import log_security_event
from app.gateway.auth import assert_patient_access, get_current_user
from app.gateway.pii_sanitizer import pii_sanitizer
from app.memory.session_memory import session_memory
from app.models.database import get_db
from app.models.entities import ChatMessage, ChatSession, ExecutionTrace, LangGraphCheckpointSnapshot, Patient, User, utcnow
from app.models.schemas import ChatResumeRequest, ChatTurnRequest, SessionRenameRequest
from app.orchestrator.core import _build_clean_session_title, orchestrator_core

router = APIRouter(prefix="/api/chat", tags=["Conversational Agent"])


@router.post("/stream")
async def chat_stream(
    req: ChatTurnRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_patient_access(user, req.patient_id)

    async def event_generator():
        try:
            async for evt in orchestrator_core.run_turn_stream(
                db=db,
                user=user,
                patient_id=req.patient_id,
                message=req.message,
                session_id=req.session_id,
                hitl_confirm_high_risk=req.hitl_confirm_high_risk,
            ):
                payload = json.dumps(evt["data"], ensure_ascii=False)
                yield f"event: {evt['event']}\ndata: {payload}\n\n"
        except Exception as exc:
            err = json.dumps({"message": str(exc)}, ensure_ascii=False)
            yield f"event: error\ndata: {err}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


@router.post("/resume")
async def chat_resume_hitl(
    req: ChatResumeRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Explicitly resume a suspended LangGraph interrupt() checkpoint using Command(resume=...)."""
    assert_patient_access(user, req.patient_id)
    events = []
    final_data = None
    try:
        async for evt in orchestrator_core.run_turn_stream(
            db=db,
            user=user,
            patient_id=req.patient_id,
            message=req.resume_value,
            session_id=req.session_id,
            explicit_resume=True,
        ):
            events.append(evt)
            if evt["event"] == "final_answer":
                final_data = evt["data"]
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return {"final": final_data, "events": events}


@router.post("/turn")
async def chat_turn_sync(
    req: ChatTurnRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Non-streaming JSON endpoint collecting full SSE events (handy for automated integration testing)."""
    assert_patient_access(user, req.patient_id)
    events = []
    final_data = None
    async for evt in orchestrator_core.run_turn_stream(
        db=db,
        user=user,
        patient_id=req.patient_id,
        message=req.message,
        session_id=req.session_id,
        hitl_confirm_high_risk=req.hitl_confirm_high_risk,
    ):
        events.append(evt)
        if evt["event"] == "final_answer":
            final_data = evt["data"]
    return {"final": final_data, "events": events}


@router.get("/sessions")
def list_sessions(
    patient_id: str = Query(...),
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    assert_patient_access(user, patient_id)
    stmt = (
        select(ChatSession)
        .where(ChatSession.patient_id == patient_id)
        .order_by(ChatSession.updated_at.desc())
        .limit(20)
    )
    rows = list(db.scalars(stmt).all())
    session_ids = [s.id for s in rows]
    interrupted_map: dict[str, bool] = {}
    msg_counts: dict[str, int] = {}
    if session_ids:
        ckpts = db.scalars(
            select(LangGraphCheckpointSnapshot).where(LangGraphCheckpointSnapshot.thread_id.in_(session_ids))
        ).all()
        interrupted_map = {c.thread_id: bool(c.is_interrupted) for c in ckpts}
        cnt_rows = db.execute(
            select(ChatMessage.session_id, func.count(ChatMessage.id))
            .where(ChatMessage.session_id.in_(session_ids))
            .group_by(ChatMessage.session_id)
        ).all()
        msg_counts = {str(sid): int(cnt) for sid, cnt in cnt_rows}
    return [
        {
            "id": s.id,
            "patient_id": s.patient_id,
            "title": s.title,
            "is_interrupted": interrupted_map.get(s.id, False),
            "message_count": msg_counts.get(s.id, 0),
            "updated_at": s.updated_at.isoformat() if s.updated_at else None,
        }
        for s in rows
    ]


@router.get("/sessions/{session_id}/checkpoint")
async def get_session_checkpoint(
    session_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Inspect persistent LangGraph checkpoint status and pending HITL interrupts."""
    sess = db.get(ChatSession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="会话不存在")
    assert_patient_access(user, sess.patient_id)
    return await orchestrator_core.get_thread_checkpoint_status(db, session_id)


@router.get("/sessions/{session_id}/messages")
def get_session_messages(
    session_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    sess = db.get(ChatSession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="会话不存在")
    assert_patient_access(user, sess.patient_id)
    stmt = select(ChatMessage).where(ChatMessage.session_id == session_id).order_by(ChatMessage.id.asc())
    msgs = list(db.scalars(stmt).all())
    trace_ids = [m.trace_id for m in msgs if m.trace_id]
    traces_by_id: dict[str, ExecutionTrace] = {}
    if trace_ids:
        t_rows = db.scalars(select(ExecutionTrace).where(ExecutionTrace.trace_id.in_(trace_ids))).all()
        traces_by_id = {t.trace_id: t for t in t_rows}
    out = []
    for m in msgs:
        tr = traces_by_id.get(m.trace_id) if m.trace_id else None
        refl = (tr.reflection or {}) if tr else {}
        out.append(
            {
                "id": str(m.id),
                "role": m.role,
                "content": m.content,
                "trace_id": m.trace_id,
                "follow_ups": m.follow_ups or [],
                "clarification_options": m.clarification_options or [],
                "citations": refl.get("citations") or [],
                "engine_mode": tr.engine_mode if tr else None,
                "interrupted": bool(refl.get("hitl_interrupted")),
                "interrupt_type": refl.get("interrupt_type"),
                "total_latency_ms": tr.total_latency_ms if tr else None,
                "created_at": m.created_at.isoformat() if m.created_at else None,
            }
        )
    return out


@router.patch("/sessions/{session_id}")
def rename_session(
    session_id: str,
    req: SessionRenameRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Rename a saved chat session while preserving zero-PII storage discipline."""
    sess = db.get(ChatSession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="会话不存在")
    assert_patient_access(user, sess.patient_id)
    pat = db.get(Patient, sess.patient_id)
    sanitized = pii_sanitizer.sanitize(req.title, known_names=[pat.name] if pat else []).sanitized_text
    clean_title = _build_clean_session_title(sanitized, max_len=60)
    sess.title = clean_title
    sess.updated_at = utcnow()
    db.commit()
    return {
        "id": sess.id,
        "patient_id": sess.patient_id,
        "title": sess.title,
        "updated_at": sess.updated_at.isoformat() if sess.updated_at else None,
    }


@router.delete("/sessions/{session_id}")
def delete_session(
    session_id: str,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Delete a chat session, its messages, and its LangGraph checkpoint while retaining append-only audit traces."""
    sess = db.get(ChatSession, session_id)
    if not sess:
        raise HTTPException(status_code=404, detail="会话不存在")
    assert_patient_access(user, sess.patient_id)
    db.execute(delete(ChatMessage).where(ChatMessage.session_id == session_id))
    db.execute(delete(LangGraphCheckpointSnapshot).where(LangGraphCheckpointSnapshot.thread_id == session_id))
    db.delete(sess)
    db.commit()
    # Atomically evict in-memory checkpointer (storage/blobs/writes/LRU) and Redis short-term caches
    orchestrator_core.checkpointer.evict_thread(session_id)
    session_memory.clear_session(session_id)
    log_security_event("SESSION_DELETED", user.username, f"session_id={session_id} patient_id={sess.patient_id}")
    return {"deleted": True, "id": session_id}

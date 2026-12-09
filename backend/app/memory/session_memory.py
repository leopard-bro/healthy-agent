"""Short-term session memory backed by Redis CacheAdapter with PostgreSQL/SQLite fallback (GB/Z 242 6.4.1 / C13)."""
from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.memory.redis_cache import cache_adapter
from app.models.entities import ChatMessage, ChatSession


class SessionMemoryStore:
    def __init__(self, window_size: int = 6):
        self.window_size = window_size

    def _hist_key(self, session_id: str) -> str:
        return f"opencha:sess:{session_id}:history"

    def _clarify_key(self, session_id: str) -> str:
        return f"opencha:sess:{session_id}:clarify"

    def get_recent_history(self, db: Session, session_id: str) -> list[dict]:
        cached = cache_adapter.get_json(self._hist_key(session_id))
        if isinstance(cached, list) and cached:
            return cached[-self.window_size :]

        stmt = (
            select(ChatMessage)
            .where(ChatMessage.session_id == session_id)
            .order_by(ChatMessage.id.desc())
            .limit(self.window_size)
        )
        rows = list(db.scalars(stmt).all())
        rows.reverse()
        history = [{"role": m.role, "content": m.content} for m in rows]
        if history:
            cache_adapter.set_json(self._hist_key(session_id), history, ttl_sec=7200)
        return history

    def append_turn_cache(self, session_id: str, role: str, content: str) -> None:
        current = cache_adapter.get_json(self._hist_key(session_id)) or []
        current.append({"role": role, "content": content[:500]})
        cache_adapter.set_json(self._hist_key(session_id), current[-self.window_size :], ttl_sec=7200)

    def get_pending_clarification(self, db: Session, session_id: str) -> dict | None:
        cached = cache_adapter.get_json(self._clarify_key(session_id))
        if cached is not None:
            return cached
        sess = db.get(ChatSession, session_id)
        return sess.pending_clarification if sess else None

    def set_pending_clarification(self, db: Session, session_id: str, state: dict | None) -> None:
        if state is None:
            cache_adapter.delete(self._clarify_key(session_id))
        else:
            cache_adapter.set_json(self._clarify_key(session_id), state, ttl_sec=1800)
        sess = db.get(ChatSession, session_id)
        if sess:
            sess.pending_clarification = state
            db.add(sess)
            db.commit()


session_memory = SessionMemoryStore(window_size=6)

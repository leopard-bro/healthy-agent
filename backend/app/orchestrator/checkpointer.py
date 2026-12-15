"""SQLAlchemy-backed persistent LangGraph Checkpointer with Write-Coalescing (PostgreSQL + SQLite compatible)."""
from __future__ import annotations

import logging
import pickle
import threading
from collections import defaultdict
from typing import Any, Sequence

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import ChannelVersions, Checkpoint, CheckpointMetadata, CheckpointTuple
from langgraph.checkpoint.memory import InMemorySaver
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.database import SessionLocal
from app.models.entities import LangGraphCheckpointSnapshot

logger = logging.getLogger("opencha.checkpointer")


class SQLAlchemyCheckpointSaver(InMemorySaver):
    """Persists LangGraph thread checkpoints & pending writes into SQLAlchemy (PostgreSQL / SQLite).

    Uses write-coalescing to eliminate per-node DB write amplification under high concurrency:
      - Intermediate graph steps execute at in-memory speed (zero SQLite lock contention)
      - Any `__interrupt__` write (HITL suspension) is persisted immediately for crash durability
      - Turn completion flushes a single atomic snapshot UPSERT via `persist_thread(thread_id, db=db)`
    """

    def __init__(self):
        super().__init__()
        self._hydrated_threads: set[str] = set()
        self._db_lock = threading.Lock()

    def persist_thread(
        self,
        thread_id: str,
        db: Session | None = None,
        is_interrupted: bool | None = None,
    ) -> None:
        """Atomically persist a thread's latest checkpoint & interrupt writes to SQLAlchemy."""
        try:
            with self._db_lock:
                thread_storage = {
                    ns: dict(ckpts) for ns, ckpts in self.storage.get(thread_id, {}).items()
                }
                thread_blobs = {
                    k: v for k, v in self.blobs.items() if k[0] == thread_id
                }
                thread_writes = {
                    k: dict(v) for k, v in self.writes.items() if k[0] == thread_id
                }
                if is_interrupted is not None:
                    has_interrupt = bool(is_interrupted)
                else:
                    root_ckpts = thread_storage.get("") or {}
                    latest_ckpt_id = max(root_ckpts.keys()) if root_ckpts else None
                    latest_writes = thread_writes.get((thread_id, "", latest_ckpt_id), {}) if latest_ckpt_id else {}
                    has_interrupt = any(w[1] == "__interrupt__" for w in latest_writes.values())
                payload = pickle.dumps(
                    {
                        "storage": thread_storage,
                        "blobs": thread_blobs,
                        "writes": thread_writes,
                    }
                )
                own_session = db is None
                sess = db if db is not None else SessionLocal()
                try:
                    row = sess.get(LangGraphCheckpointSnapshot, thread_id)
                    if row is None:
                        row = LangGraphCheckpointSnapshot(
                            thread_id=thread_id,
                            payload_blob=payload,
                            is_interrupted=has_interrupt,
                        )
                    else:
                        row.payload_blob = payload
                        row.is_interrupted = has_interrupt
                    sess.add(row)
                    sess.commit()
                finally:
                    if own_session:
                        sess.close()
        except Exception as exc:
            logger.warning("Checkpoint DB persistence skipped for thread=%s: %s", thread_id, exc)

    def _hydrate_thread_if_needed(self, thread_id: str) -> None:
        if thread_id in self._hydrated_threads or thread_id in self.storage:
            self._hydrated_threads.add(thread_id)
            return
        self._hydrated_threads.add(thread_id)
        try:
            db = SessionLocal()
            try:
                row = db.get(LangGraphCheckpointSnapshot, thread_id)
                if row is None or not row.payload_blob:
                    return
                data = pickle.loads(row.payload_blob)
                for ns, ckpts in (data.get("storage") or {}).items():
                    self.storage[thread_id][ns].update(ckpts)
                for bk, bv in (data.get("blobs") or {}).items():
                    self.blobs[bk] = bv
                for wk, wv in (data.get("writes") or {}).items():
                    self.writes[wk].update(wv)
            finally:
                db.close()
        except Exception as exc:
            logger.warning("Checkpoint DB hydration failed for thread=%s: %s", thread_id, exc)

    def load_all_from_db(self) -> int:
        """Warm in-memory cache with all persisted checkpoints on application startup."""
        loaded = 0
        try:
            db = SessionLocal()
            try:
                rows = list(db.scalars(select(LangGraphCheckpointSnapshot)).all())
                for row in rows:
                    self._hydrated_threads.discard(row.thread_id)
                    self._hydrate_thread_if_needed(row.thread_id)
                    loaded += 1
            finally:
                db.close()
        except Exception as exc:
            logger.warning("Initial checkpoint warmup skipped: %s", exc)
        return loaded

    def get_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        thread_id = config.get("configurable", {}).get("thread_id")
        if thread_id:
            self._hydrate_thread_if_needed(thread_id)
        return super().get_tuple(config)

    async def aget_tuple(self, config: RunnableConfig) -> CheckpointTuple | None:
        return self.get_tuple(config)

    def put(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        res = super().put(config, checkpoint, metadata, new_versions)
        thread_id = config["configurable"]["thread_id"]
        self._hydrated_threads.add(thread_id)
        return res

    async def aput(
        self,
        config: RunnableConfig,
        checkpoint: Checkpoint,
        metadata: CheckpointMetadata,
        new_versions: ChannelVersions,
    ) -> RunnableConfig:
        return self.put(config, checkpoint, metadata, new_versions)

    def put_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        super().put_writes(config, writes, task_id, task_path)
        thread_id = config["configurable"]["thread_id"]
        self._hydrated_threads.add(thread_id)
        # Immediately persist HITL interrupt breakpoints for crash-recovery durability
        if any(channel == "__interrupt__" for channel, _ in writes):
            self.persist_thread(thread_id, db=config.get("configurable", {}).get("db"), is_interrupted=True)

    async def aput_writes(
        self,
        config: RunnableConfig,
        writes: Sequence[tuple[str, Any]],
        task_id: str,
        task_path: str = "",
    ) -> None:
        self.put_writes(config, writes, task_id, task_path)

    def clear_memory_cache_for_test(self) -> None:
        """Simulate a full backend process restart in tests (forces re-hydration from DB)."""
        self.storage = defaultdict(lambda: defaultdict(dict))
        self.blobs = {}
        self.writes = defaultdict(dict)
        self._hydrated_threads.clear()

    def stats(self) -> dict[str, Any]:
        """O(1) SQL aggregate count without reading checkpoint payload blobs."""
        try:
            db = SessionLocal()
            try:
                total = db.scalar(select(func.count(LangGraphCheckpointSnapshot.thread_id))) or 0
                interrupted = (
                    db.scalar(
                        select(func.count(LangGraphCheckpointSnapshot.thread_id)).where(
                            LangGraphCheckpointSnapshot.is_interrupted.is_(True)
                        )
                    )
                    or 0
                )
                return {
                    "backend": "sqlalchemy_persistent_checkpointer",
                    "persisted_threads": int(total),
                    "interrupted_threads": int(interrupted),
                }
            finally:
                db.close()
        except Exception:
            return {
                "backend": "sqlalchemy_persistent_checkpointer",
                "persisted_threads": len(self.storage),
                "interrupted_threads": 0,
            }

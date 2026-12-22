"""SQLAlchemy-backed persistent LangGraph Checkpointer with Zero-Pickle JSON v2 & Bounded LRU (P3-3)."""
from __future__ import annotations

import base64
import json
import logging
import threading
from collections import OrderedDict, defaultdict
from datetime import datetime, timedelta, timezone
from typing import Any, Sequence

from langchain_core.runnables import RunnableConfig
from langgraph.checkpoint.base import ChannelVersions, Checkpoint, CheckpointMetadata, CheckpointTuple
from langgraph.checkpoint.memory import InMemorySaver
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.config import settings
from app.models.database import SessionLocal
from app.models.entities import LangGraphCheckpointSnapshot

logger = logging.getLogger("opencha.checkpointer")

SERIALIZER_VERSION_JSON_V2 = 2


def _encode_typed_pair(pair: tuple[str, bytes]) -> list[str]:
    return [str(pair[0]), base64.b64encode(pair[1]).decode("ascii")]


def _decode_typed_pair(raw: Sequence[str]) -> tuple[str, bytes]:
    return (str(raw[0]), base64.b64decode(str(raw[1]).encode("ascii")))


def _serialize_thread_v2(
    thread_storage: dict[str, dict[str, tuple]],
    thread_blobs: dict[tuple, tuple[str, bytes]],
    thread_writes: dict[tuple, dict[tuple, tuple]],
) -> bytes:
    """Serialize a thread's InMemorySaver state into a safe, versioned UTF-8 JSON envelope (zero pickle)."""
    enc_storage: dict[str, dict[str, list[Any]]] = {}
    for ns, ckpts in thread_storage.items():
        enc_storage[str(ns)] = {
            str(ckpt_id): [
                _encode_typed_pair(val[0]),
                _encode_typed_pair(val[1]),
                val[2],
            ]
            for ckpt_id, val in ckpts.items()
        }

    enc_blobs: list[list[Any]] = [
        [list(bk), _encode_typed_pair(bv)] for bk, bv in thread_blobs.items()
    ]

    enc_writes: list[list[Any]] = []
    for wk, inner in thread_writes.items():
        items: list[list[Any]] = []
        for ik, wv in inner.items():
            # wv is (task_id, channel, (type_str, bytes)) or 4-tuple with task_path
            encoded_wv: list[Any] = [wv[0], wv[1], _encode_typed_pair(wv[2])]
            if len(wv) > 3:
                encoded_wv.extend(wv[3:])
            items.append([list(ik), encoded_wv])
        enc_writes.append([list(wk), items])

    envelope = {
        "v": SERIALIZER_VERSION_JSON_V2,
        "format": "langgraph_json_typed_v2",
        "storage": enc_storage,
        "blobs": enc_blobs,
        "writes": enc_writes,
    }
    return json.dumps(envelope, ensure_ascii=False, separators=(",", ":")).encode("utf-8")


def _deserialize_thread_v2(payload_blob: bytes) -> tuple[dict, dict, dict] | None:
    """Safely deserialize UTF-8 JSON v2 envelope; rejects legacy pickle payloads without executing them."""
    try:
        envelope = json.loads(payload_blob.decode("utf-8"))
    except Exception:
        logger.warning("Refusing to load non-JSON/legacy checkpoint payload (zero-pickle policy).")
        return None

    if not isinstance(envelope, dict) or envelope.get("v") != SERIALIZER_VERSION_JSON_V2:
        logger.warning("Unsupported checkpoint envelope version: %s", envelope.get("v") if isinstance(envelope, dict) else None)
        return None

    dec_storage: dict[str, dict[str, tuple]] = {}
    for ns, ckpts in (envelope.get("storage") or {}).items():
        dec_storage[str(ns)] = {
            str(ckpt_id): (
                _decode_typed_pair(val[0]),
                _decode_typed_pair(val[1]),
                val[2],
            )
            for ckpt_id, val in ckpts.items()
        }

    dec_blobs: dict[tuple, tuple[str, bytes]] = {
        tuple(bk): _decode_typed_pair(bv) for bk, bv in (envelope.get("blobs") or [])
    }

    dec_writes: dict[tuple, dict[tuple, tuple]] = {}
    for wk, items in (envelope.get("writes") or []):
        inner: dict[tuple, tuple] = {}
        for ik, wv in items:
            key_tuple = (str(ik[0]), int(ik[1]))
            rest = tuple(wv[3:]) if len(wv) > 3 else ()
            inner[key_tuple] = (wv[0], wv[1], _decode_typed_pair(wv[2]), *rest)
        dec_writes[tuple(wk)] = inner

    return dec_storage, dec_blobs, dec_writes


class SQLAlchemyCheckpointSaver(InMemorySaver):
    """Persists LangGraph thread checkpoints into SQLAlchemy (PostgreSQL / SQLite) with:
      - Zero-Pickle UTF-8 JSON v2 serialization (eliminates pickle RCE & version brittleness)
      - Write-Coalescing (zero per-node DB write amplification; immediate flush on HITL interrupt)
      - On-demand lazy hydration + bounded LRU in-memory thread cache (prevents startup/runtime OOM)
    """

    def __init__(self, max_cached_threads: int | None = None):
        super().__init__()
        self._hydrated_threads: set[str] = set()
        self._lru: OrderedDict[str, None] = OrderedDict()
        self._max_cached_threads = max(2, int(max_cached_threads or settings.checkpoint_cache_max_threads))
        self._db_lock = threading.Lock()

    def _evict_memory_only(self, thread_id: str) -> None:
        """Evict a thread's in-memory checkpoint structures while keeping its persisted DB row intact."""
        self.storage.pop(thread_id, None)
        for bk in [k for k in self.blobs.keys() if k[0] == thread_id]:
            self.blobs.pop(bk, None)
        for wk in [k for k in self.writes.keys() if k[0] == thread_id]:
            self.writes.pop(wk, None)
        self._hydrated_threads.discard(thread_id)
        self._lru.pop(thread_id, None)

    def _touch_lru_locked(self, thread_id: str) -> None:
        self._lru.pop(thread_id, None)
        self._lru[thread_id] = None
        while len(self._lru) > self._max_cached_threads:
            oldest_tid, _ = self._lru.popitem(last=False)
            if oldest_tid == thread_id:
                self._lru[oldest_tid] = None
                break
            self._evict_memory_only(oldest_tid)

    def evict_thread(self, thread_id: str) -> None:
        """Completely evict a deleted thread from all in-memory caches (storage, blobs, writes, LRU)."""
        with self._db_lock:
            self._evict_memory_only(thread_id)

    def persist_thread(
        self,
        thread_id: str,
        db: Session | None = None,
        is_interrupted: bool | None = None,
    ) -> None:
        """Atomically persist a thread's latest checkpoint & interrupt writes as safe JSON v2 bytes."""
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

                payload = _serialize_thread_v2(thread_storage, thread_blobs, thread_writes)
                payload_size = len(payload)
                self._touch_lru_locked(thread_id)

                own_session = db is None
                sess = db if db is not None else SessionLocal()
                try:
                    row = sess.get(LangGraphCheckpointSnapshot, thread_id)
                    if row is None:
                        row = LangGraphCheckpointSnapshot(
                            thread_id=thread_id,
                            payload_blob=payload,
                            serializer_version=SERIALIZER_VERSION_JSON_V2,
                            payload_size_bytes=payload_size,
                            is_interrupted=has_interrupt,
                        )
                    else:
                        row.payload_blob = payload
                        row.serializer_version = SERIALIZER_VERSION_JSON_V2
                        row.payload_size_bytes = payload_size
                        row.is_interrupted = has_interrupt
                    sess.add(row)
                    sess.commit()
                finally:
                    if own_session:
                        sess.close()
        except Exception as exc:
            logger.warning("Checkpoint DB persistence skipped for thread=%s: %s", thread_id, exc)

    def _hydrate_thread_if_needed(self, thread_id: str) -> None:
        with self._db_lock:
            if thread_id in self._hydrated_threads or thread_id in self.storage:
                self._hydrated_threads.add(thread_id)
                self._touch_lru_locked(thread_id)
                return
            self._hydrated_threads.add(thread_id)
            try:
                db = SessionLocal()
                try:
                    row = db.get(LangGraphCheckpointSnapshot, thread_id)
                    if row is None or not row.payload_blob:
                        self._touch_lru_locked(thread_id)
                        return
                    parsed = _deserialize_thread_v2(row.payload_blob)
                    if parsed is None:
                        self._touch_lru_locked(thread_id)
                        return
                    dec_storage, dec_blobs, dec_writes = parsed
                    for ns, ckpts in dec_storage.items():
                        self.storage[thread_id][ns].update(ckpts)
                    for bk, bv in dec_blobs.items():
                        self.blobs[bk] = bv
                    for wk, wv in dec_writes.items():
                        self.writes[wk].update(wv)
                    self._touch_lru_locked(thread_id)
                finally:
                    db.close()
            except Exception as exc:
                logger.warning("Checkpoint DB hydration failed for thread=%s: %s", thread_id, exc)

    def load_all_from_db(self) -> int:
        """Deprecated eager loader replaced by on-demand lazy hydration + bounded LRU cache."""
        return 0

    def prune_expired_checkpoints(self, retention_days: int = 30) -> int:
        """Remove non-interrupted persisted checkpoint snapshots older than retention_days."""
        cutoff = datetime.now(timezone.utc) - timedelta(days=max(1, retention_days))
        db = SessionLocal()
        try:
            stmt = (
                delete(LangGraphCheckpointSnapshot)
                .where(
                    LangGraphCheckpointSnapshot.is_interrupted.is_(False),
                    LangGraphCheckpointSnapshot.updated_at < cutoff,
                )
            )
            res = db.execute(stmt)
            db.commit()
            return int(res.rowcount or 0)
        finally:
            db.close()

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
        with self._db_lock:
            self._hydrated_threads.add(thread_id)
            self._touch_lru_locked(thread_id)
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
        with self._db_lock:
            self._hydrated_threads.add(thread_id)
            self._touch_lru_locked(thread_id)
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
        with self._db_lock:
            self.storage = defaultdict(lambda: defaultdict(dict))
            self.blobs = {}
            self.writes = defaultdict(dict)
            self._hydrated_threads.clear()
            self._lru.clear()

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
                    "serializer": "json_v2_zero_pickle",
                    "persisted_threads": int(total),
                    "interrupted_threads": int(interrupted),
                    "cached_threads": len(self._lru),
                    "cache_limit": self._max_cached_threads,
                }
            finally:
                db.close()
        except Exception:
            return {
                "backend": "sqlalchemy_persistent_checkpointer",
                "serializer": "json_v2_zero_pickle",
                "persisted_threads": len(self.storage),
                "interrupted_threads": 0,
                "cached_threads": len(self._lru),
                "cache_limit": self._max_cached_threads,
            }

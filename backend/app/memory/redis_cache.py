"""Redis short-term session cache & rate-limit adapter with automatic in-memory TTL fallback (C13a)."""
from __future__ import annotations

import json
import logging
import time
from typing import Any

from app.config import settings

logger = logging.getLogger("opencha.cache")


class CacheAdapter:
    """Unified key-value TTL cache interface backed by Redis (production) or RAM (local fallback)."""

    def __init__(self):
        self._redis = None
        self._mem: dict[str, tuple[float, str]] = {}
        self.backend_name = "memory_dev_fallback"
        self._init_redis()

    def _init_redis(self):
        try:
            import redis  # type: ignore

            client = redis.Redis.from_url(
                settings.redis_url,
                socket_connect_timeout=1.0,
                socket_timeout=1.0,
                decode_responses=True,
            )
            client.ping()
            self._redis = client
            self.backend_name = "redis"
        except Exception as exc:
            if not settings.dev_fallback:
                raise
            logger.warning(
                "Redis unreachable (%s); OPENCHA_DEV_FALLBACK=true -> activating in-memory TTL cache.",
                type(exc).__name__,
            )
            self._redis = None
            self.backend_name = "memory_dev_fallback"

    def get_json(self, key: str) -> Any | None:
        if self._redis is not None:
            raw = self._redis.get(key)
            return json.loads(raw) if raw else None
        entry = self._mem.get(key)
        if not entry:
            return None
        exp, raw = entry
        if exp < time.time():
            self._mem.pop(key, None)
            return None
        return json.loads(raw)

    def set_json(self, key: str, value: Any, ttl_sec: int = 3600) -> None:
        raw = json.dumps(value, ensure_ascii=False)
        if self._redis is not None:
            self._redis.setex(key, ttl_sec, raw)
            return
        self._mem[key] = (time.time() + ttl_sec, raw)

    @property
    def raw_redis_client(self):
        """Expose underlying redis.Redis client (or None in local memory fallback mode)."""
        return self._redis

    def delete(self, key: str) -> None:
        if self._redis is not None:
            self._redis.delete(key)
            return
        self._mem.pop(key, None)

    def delete_prefix(self, prefix: str) -> int:
        """Non-blocking SCAN-based prefix eviction (safe for Redis & memory fallback)."""
        deleted = 0
        if self._redis is not None:
            keys = list(self._redis.scan_iter(match=f"{prefix}*", count=200))
            if keys:
                deleted = int(self._redis.delete(*keys) or 0)
            return deleted
        for k in [key for key in self._mem.keys() if key.startswith(prefix)]:
            self._mem.pop(k, None)
            deleted += 1
        return deleted


cache_adapter = CacheAdapter()

"""Production API Gateway Middleware: Redis Lua Distributed Sliding-Window Rate Limiter & OWASP Headers (P2-2 / P3-4)."""
from __future__ import annotations

import hashlib
import logging
import threading
import time
import uuid
from collections import defaultdict, deque
from typing import Callable

from fastapi import Request, Response
from fastapi.responses import JSONResponse
from starlette.middleware.base import BaseHTTPMiddleware

from app.config import settings
from app.gateway.audit import log_security_event
from app.gateway.telemetry import telemetry
from app.memory.redis_cache import cache_adapter

logger = logging.getLogger("opencha.ratelimit")

_EXEMPT_PREFIXES = ("/api/health", "/metrics", "/docs", "/openapi.json", "/redoc")
_REDIS_RL_PREFIX = "opencha:rl:"

# Atomic Redis ZSET sliding-window rate limiter script (single RTT, race-free across multi-worker pods)
_LUA_SLIDING_WINDOW = """
local key = KEYS[1]
local now_ms = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local limit = tonumber(ARGV[3])
local member = ARGV[4]
local cutoff = now_ms - window_ms

redis.call('ZREMRANGEBYSCORE', key, '-inf', cutoff)
local count = redis.call('ZCARD', key)
if count >= limit then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_ms = window_ms
  if oldest[2] then
    retry_ms = window_ms - (now_ms - tonumber(oldest[2]))
    if retry_ms < 1000 then
      retry_ms = 1000
    end
  end
  return {0, 0, math.ceil(retry_ms / 1000)}
end

redis.call('ZADD', key, now_ms, member)
redis.call('PEXPIRE', key, window_ms + 1000)
return {1, limit - count - 1, 0}
"""


class SlidingWindowRateLimiter:
    """Distributed Redis Lua ZSET sliding-window limiter with automatic thread-safe in-memory fallback."""

    def __init__(self, max_requests: int = 180, window_sec: float = 60.0, enabled: bool = True):
        self.max_requests = max_requests
        self.window_sec = window_sec
        self.enabled = enabled
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lua_script = None
        self._redis_bound_id: int | None = None

    def _get_redis_script(self):
        client = cache_adapter.raw_redis_client
        if client is None:
            return None
        if self._lua_script is None or self._redis_bound_id != id(client):
            self._lua_script = client.register_script(_LUA_SLIDING_WINDOW)
            self._redis_bound_id = id(client)
        return self._lua_script

    @property
    def backend_name(self) -> str:
        return "redis_lua_sliding_window" if cache_adapter.raw_redis_client is not None else "memory_sliding_window"

    def _check_memory(self, key: str) -> tuple[bool, int, int]:
        now = time.monotonic()
        cutoff = now - self.window_sec
        with self._lock:
            dq = self._buckets[key]
            while dq and dq[0] <= cutoff:
                dq.popleft()
            if len(dq) >= self.max_requests:
                retry_after = max(1, int(self.window_sec - (now - dq[0])) + 1)
                return False, 0, retry_after
            dq.append(now)
            remaining = max(0, self.max_requests - len(dq))
            return True, remaining, 0

    def check(self, key: str) -> tuple[bool, int, int]:
        """Return (allowed, remaining, retry_after_sec)."""
        if not self.enabled or self.max_requests <= 0:
            return True, self.max_requests, 0

        script = self._get_redis_script()
        if script is not None:
            try:
                now_ms = int(time.time() * 1000)
                window_ms = int(self.window_sec * 1000)
                member = f"{now_ms}:{uuid.uuid4().hex[:8]}"
                res = script(
                    keys=[f"{_REDIS_RL_PREFIX}{key}"],
                    args=[now_ms, window_ms, int(self.max_requests), member],
                )
                return bool(int(res[0])), max(0, int(res[1])), max(0, int(res[2]))
            except Exception as exc:
                logger.warning("Redis Lua rate limiter fallback to memory: %s", type(exc).__name__)

        return self._check_memory(key)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()
        try:
            cache_adapter.delete_prefix(_REDIS_RL_PREFIX)
        except Exception:
            pass


rate_limiter = SlidingWindowRateLimiter(
    max_requests=settings.rate_limit_rpm,
    window_sec=60.0,
    enabled=settings.rate_limit_enabled,
)


def _client_key_from_request(request: Request) -> str:
    auth = request.headers.get("authorization") or ""
    if auth.lower().startswith("bearer ") and len(auth) > 16:
        digest = hashlib.sha256(auth[7:].strip().encode("utf-8")).hexdigest()[:16]
        return f"tok:{digest}"
    cookie_tok = request.cookies.get(settings.auth_cookie_name) or ""
    if len(cookie_tok) > 16:
        digest = hashlib.sha256(cookie_tok.strip().encode("utf-8")).hexdigest()[:16]
        return f"ck:{digest}"
    client_host = request.client.host if request.client else "unknown"
    return f"ip:{client_host}"


class ProductionGatewayMiddleware(BaseHTTPMiddleware):
    """Unified ASGI middleware for request correlation ID, sliding-window rate limiting, Prometheus latency, and OWASP headers."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        req_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:10]}"
        client_ip = request.client.host if request.client else None
        t0 = time.perf_counter()
        path = request.url.path
        exempt = any(path.startswith(p) for p in _EXEMPT_PREFIXES) or request.method == "OPTIONS"

        remaining = rate_limiter.max_requests
        if not exempt and rate_limiter.enabled:
            key = _client_key_from_request(request)
            allowed, remaining, retry_after = rate_limiter.check(key)
            if not allowed:
                telemetry.record_rate_limit_blocked()
                elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
                telemetry.record_http_request(request.method, path, 429, elapsed_ms)
                log_security_event(
                    "RATE_LIMIT_EXCEEDED",
                    key,
                    f"path={path} limit={rate_limiter.max_requests}/min backend={rate_limiter.backend_name}",
                    severity="HIGH",
                    client_ip=client_ip,
                    request_id=req_id,
                )
                resp = JSONResponse(
                    status_code=429,
                    content={"detail": f"请求频率超限（上限 {rate_limiter.max_requests} 次/分钟），请 {retry_after} 秒后重试。"},
                )
                resp.headers["Retry-After"] = str(retry_after)
                resp.headers["X-RateLimit-Limit"] = str(rate_limiter.max_requests)
                resp.headers["X-RateLimit-Remaining"] = "0"
                resp.headers["X-Request-ID"] = req_id
                self._apply_security_headers(resp)
                return resp

        response = await call_next(request)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        telemetry.record_http_request(request.method, path, response.status_code, elapsed_ms)

        response.headers["X-Request-ID"] = req_id
        response.headers["X-Process-Time-Ms"] = str(elapsed_ms)
        if not exempt and rate_limiter.enabled:
            response.headers["X-RateLimit-Limit"] = str(rate_limiter.max_requests)
            response.headers["X-RateLimit-Remaining"] = str(remaining)
        self._apply_security_headers(response)
        return response

    @staticmethod
    def _apply_security_headers(response: Response) -> None:
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")

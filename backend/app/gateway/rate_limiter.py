"""Production API Gateway Middleware: Sliding-Window Rate Limiter, OWASP Security Headers & Telemetry Correlation (P2-2)."""
from __future__ import annotations

import hashlib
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

_EXEMPT_PREFIXES = ("/api/health", "/metrics", "/docs", "/openapi.json", "/redoc")


class SlidingWindowRateLimiter:
    """Thread-safe sliding-window RPM rate limiter keyed by JWT principal or client IP."""

    def __init__(self, max_requests: int = 180, window_sec: float = 60.0, enabled: bool = True):
        self.max_requests = max_requests
        self.window_sec = window_sec
        self.enabled = enabled
        self._lock = threading.Lock()
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> tuple[bool, int, int]:
        """Return (allowed, remaining, retry_after_sec)."""
        if not self.enabled or self.max_requests <= 0:
            return True, self.max_requests, 0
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

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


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
    client_host = request.client.host if request.client else "unknown"
    return f"ip:{client_host}"


class ProductionGatewayMiddleware(BaseHTTPMiddleware):
    """Unified ASGI middleware for request correlation ID, sliding-window rate limiting, Prometheus latency, and OWASP headers."""

    async def dispatch(self, request: Request, call_next: Callable) -> Response:
        req_id = request.headers.get("X-Request-ID") or f"req_{uuid.uuid4().hex[:10]}"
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
                log_security_event("RATE_LIMIT_EXCEEDED", key, f"path={path} limit={rate_limiter.max_requests}/min")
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

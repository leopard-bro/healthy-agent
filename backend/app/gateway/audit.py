"""Lightweight security audit event recorder (C05)."""
from __future__ import annotations

import logging
from datetime import datetime, timezone

logger = logging.getLogger("opencha.audit")
if not logger.handlers:
    handler = logging.StreamHandler()
    handler.setFormatter(logging.Formatter("[%(asctime)s] [AUDIT] %(message)s"))
    logger.addHandler(handler)
    logger.setLevel(logging.INFO)


def log_security_event(event_type: str, actor: str, detail: str) -> None:
    ts = datetime.now(timezone.utc).isoformat()
    logger.info("event=%s actor=%s ts=%s detail=%s", event_type, actor, ts, detail)

"""Pytest configuration adding backend/ to sys.path and provisioning an isolated PostgreSQL test database."""
from __future__ import annotations

import os
import sys
from pathlib import Path

from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url

ROOT = Path(__file__).resolve().parent.parent
BACKEND_DIR = ROOT / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))


def _load_backend_dotenv_url() -> str | None:
    env_file = BACKEND_DIR / ".env"
    if not env_file.exists():
        return None
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        if k.strip() == "OPENCHA_DATABASE_URL":
            return v.strip()
    return None


def _recreate_postgres_db(target_url_str: str) -> None:
    url = make_url(target_url_str)
    db_name = url.database
    if not db_name or not db_name.replace("_", "").isalnum():
        raise ValueError(f"Unsafe PostgreSQL test database name: {db_name!r}")
    admin_url = url.set(database="postgres")
    admin_eng = create_engine(admin_url, isolation_level="AUTOCOMMIT", future=True)
    try:
        with admin_eng.connect() as conn:
            conn.execute(text(f'DROP DATABASE IF EXISTS "{db_name}" WITH (FORCE)'))
            conn.execute(text(f'CREATE DATABASE "{db_name}"'))
    finally:
        admin_eng.dispose()


def _resolve_test_postgres_url() -> str:
    explicit = os.getenv("OPENCHA_TEST_DATABASE_URL", "").strip()
    if explicit:
        return explicit
    base = (
        os.getenv("OPENCHA_DATABASE_URL", "").strip()
        or _load_backend_dotenv_url()
        or "postgresql+psycopg2://opencha:opencha_secure_2026@127.0.0.1:5432/opencha"
    )
    url = make_url(base)
    return url.set(database="opencha_test").render_as_string(hide_password=False)


TEST_PG_URL = _resolve_test_postgres_url()
_recreate_postgres_db(TEST_PG_URL)

os.environ["OPENCHA_DATABASE_URL"] = TEST_PG_URL
os.environ["OPENCHA_LLM_MODE"] = "offline"
os.environ["OPENCHA_EMBEDDING_MODE"] = "deterministic"
os.environ["OPENCHA_CHROMA_EPHEMERAL"] = "true"
# Keep Redis memory fallback enabled only when CI/local runs without Redis; DB never falls back
os.environ["OPENCHA_DEV_FALLBACK"] = "true"

"""SQLAlchemy database adapter: strict PostgreSQL-only engine with connection pooling (no SQLite fallback) (C14)."""
from __future__ import annotations

import logging

from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from app.config import settings

logger = logging.getLogger("opencha.db")


class Base(DeclarativeBase):
    pass


def validate_postgres_url(url: str) -> str:
    """Reject non-PostgreSQL database URLs to prevent accidental SQLite fallback or dialect drift."""
    normalized = (url or "").strip()
    if not normalized.startswith(("postgresql://", "postgresql+psycopg2://", "postgresql+psycopg://")):
        raise ValueError(
            f"openCHA-CN 仅支持 PostgreSQL 数据库连接，拒绝非 PostgreSQL 配置：{normalized!r}。"
            "请检查 OPENCHA_DATABASE_URL。"
        )
    return normalized


def _build_engine():
    target_url = validate_postgres_url(settings.database_url)
    eng = create_engine(
        target_url,
        pool_pre_ping=True,
        pool_size=30,
        max_overflow=40,
        connect_args={"connect_timeout": 5},
        future=True,
    )
    try:
        with eng.connect() as conn:
            conn.execute(text("SELECT 1"))
    except Exception as exc:
        eng.dispose()
        logger.error("PostgreSQL connection failed (strict PostgreSQL-only mode): %s", exc)
        raise RuntimeError(
            "无法连接 PostgreSQL 数据库（系统已禁用 SQLite 保底回退）。"
            "请确认 PostgreSQL 容器或服务已启动且 OPENCHA_DATABASE_URL 配置正确。"
        ) from exc
    return eng, "postgresql"


engine, active_db_backend = _build_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db():
    from app.models import entities  # noqa: F401
    Base.metadata.create_all(bind=engine)

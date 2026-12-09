"""SQLAlchemy database adapter: PostgreSQL primary with automatic SQLite WAL dev fallback (C14)."""
from __future__ import annotations

import logging

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker
from sqlalchemy.pool import NullPool

from app.config import settings

logger = logging.getLogger("opencha.db")


class Base(DeclarativeBase):
    pass


def _build_engine():
    target_url = settings.database_url
    if target_url.startswith("sqlite"):
        eng = create_engine(
            target_url,
            connect_args={"check_same_thread": False, "timeout": 15.0},
            poolclass=NullPool,
            future=True,
        )
        _attach_sqlite_pragmas(eng)
        return eng, "sqlite"

    # Try PostgreSQL primary connection
    try:
        eng = create_engine(
            target_url,
            pool_pre_ping=True,
            pool_size=30,
            max_overflow=40,
            connect_args={"connect_timeout": 2},
            future=True,
        )
        with eng.connect() as conn:
            conn.execute(text("SELECT 1"))
        return eng, "postgresql"
    except Exception as exc:
        if not settings.dev_fallback:
            raise
        logger.warning(
            "PostgreSQL unreachable (%s); OPENCHA_DEV_FALLBACK=true -> activating local SQLite WAL fallback.",
            type(exc).__name__,
        )
        eng = create_engine(
            settings.fallback_sqlite_url,
            connect_args={"check_same_thread": False, "timeout": 15.0},
            poolclass=NullPool,
            future=True,
        )
        _attach_sqlite_pragmas(eng)
        return eng, "sqlite_dev_fallback"


def _attach_sqlite_pragmas(eng):
    @event.listens_for(eng, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA journal_mode=WAL;")
        cursor.execute("PRAGMA synchronous=NORMAL;")
        cursor.execute("PRAGMA busy_timeout=15000;")
        cursor.execute("PRAGMA foreign_keys=ON;")
        cursor.close()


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

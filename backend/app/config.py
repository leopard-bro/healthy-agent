"""Central runtime settings (PostgreSQL + ChromaDB + Redis + LangGraph + OpenAI/MCP)."""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path


def _load_dotenv_if_exists():
    env_file = Path(__file__).resolve().parent.parent / ".env"
    if not env_file.exists():
        return
    for raw in env_file.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        k, v = line.split("=", 1)
        os.environ.setdefault(k.strip(), v.strip())


_load_dotenv_if_exists()
_BACKEND_ROOT = Path(__file__).resolve().parent.parent


@dataclass(frozen=True)
class Settings:
    app_name: str = "openCHA-CN 对话式健康智能体系统"
    app_version: str = "2.0.0"

    # Multi-middleware production defaults + dev auto-fallback flag
    database_url: str = os.getenv(
        "OPENCHA_DATABASE_URL",
        "postgresql+psycopg2://opencha:opencha@127.0.0.1:5432/opencha",
    )
    fallback_sqlite_url: str = f"sqlite:///{(_BACKEND_ROOT / 'opencha.db').as_posix()}"
    redis_url: str = os.getenv("OPENCHA_REDIS_URL", "redis://127.0.0.1:6379/0")
    chroma_dir: str = os.getenv("OPENCHA_CHROMA_DIR", str(_BACKEND_ROOT / "chroma_data"))
    chroma_ephemeral: bool = os.getenv("OPENCHA_CHROMA_EPHEMERAL", "false").lower() == "true"
    dev_fallback: bool = os.getenv("OPENCHA_DEV_FALLBACK", "true").lower() == "true"

    jwt_secret: str = os.getenv("OPENCHA_JWT_SECRET", "opencha-cn-cug-sda-2026-secret-key-at-least-32b")
    jwt_algorithm: str = "HS256"
    jwt_expire_minutes: int = int(os.getenv("OPENCHA_JWT_EXPIRE_MINUTES", "120"))

    # Production Storage & Auth Hardening (P3)
    data_encryption_key: str = os.getenv("OPENCHA_DATA_ENCRYPTION_KEY", "")
    checkpoint_cache_max_threads: int = int(os.getenv("OPENCHA_CHECKPOINT_CACHE_MAX_THREADS", "256"))
    auth_cookie_name: str = os.getenv("OPENCHA_AUTH_COOKIE_NAME", "opencha_session")
    auth_cookie_secure: bool = os.getenv("OPENCHA_COOKIE_SECURE", "false").lower() == "true"
    auth_cookie_samesite: str = os.getenv("OPENCHA_COOKIE_SAMESITE", "lax").lower()
    cors_allow_origins: tuple[str, ...] = tuple(
        o.strip()
        for o in os.getenv(
            "OPENCHA_CORS_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000,http://127.0.0.1:3000",
        ).split(",")
        if o.strip()
    )

    # LLM Adapter config (C10: OpenAI-compatible via openai.AsyncOpenAI — defaults to local Ollama qwen3:8b)
    llm_mode: str = os.getenv("OPENCHA_LLM_MODE", "auto").lower()  # auto | openai | ollama | offline
    llm_base_url: str = os.getenv("OPENCHA_LLM_BASE_URL", "http://127.0.0.1:11434/v1")
    llm_api_key: str = os.getenv("OPENCHA_LLM_API_KEY", "ollama")
    llm_model: str = os.getenv("OPENCHA_LLM_MODEL", "qwen3:8b")
    llm_timeout_sec: float = float(os.getenv("OPENCHA_LLM_TIMEOUT_SEC", "35.0"))
    llm_planner_enabled: bool = os.getenv("OPENCHA_LLM_PLANNER_ENABLED", "true").lower() == "true"
    llm_planner_timeout_sec: float = float(os.getenv("OPENCHA_LLM_PLANNER_TIMEOUT_SEC", "15.0"))
    llm_think_planner: bool = os.getenv("OPENCHA_LLM_THINK_PLANNER", "false").lower() == "true"
    llm_think_synthesis: bool = os.getenv("OPENCHA_LLM_THINK_SYNTHESIS", "false").lower() == "true"

    # Semantic Embedding config (C13b: ChromaDB + Ollama bge-m3 offloaded to CPU via num_gpu=0)
    embedding_mode: str = os.getenv("OPENCHA_EMBEDDING_MODE", "auto").lower()  # auto | ollama | deterministic
    embedding_base_url: str = os.getenv("OPENCHA_EMBEDDING_BASE_URL", "http://127.0.0.1:11434")
    embedding_model: str = os.getenv("OPENCHA_EMBEDDING_MODEL", "bge-m3")
    embedding_num_gpu: int = int(os.getenv("OPENCHA_EMBEDDING_NUM_GPU", "0"))  # 0 = CPU-only to free 1.2GB VRAM for LLM
    embedding_timeout_sec: float = float(os.getenv("OPENCHA_EMBEDDING_TIMEOUT_SEC", "60.0"))

    # Gateway Hardening (P2-2): Sliding-Window Rate Limiter
    rate_limit_enabled: bool = os.getenv("OPENCHA_RATE_LIMIT_ENABLED", "true").lower() == "true"
    rate_limit_rpm: int = int(os.getenv("OPENCHA_RATE_LIMIT_RPM", "240"))


settings = Settings()

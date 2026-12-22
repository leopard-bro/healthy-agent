"""FastAPI application entry point for openCHA-CN (LangGraph + PostgreSQL/ChromaDB/Redis + MCP)."""
from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api import auth_routes, chat_routes, metrics_routes, patient_routes, report_routes, tool_routes, trace_routes
from app.config import settings
from app.gateway.rate_limiter import ProductionGatewayMiddleware, rate_limiter
from app.memory.rag_engine import rag_engine
from app.memory.redis_cache import cache_adapter
from app.models.database import SessionLocal, active_db_backend, init_db
from app.orchestrator.core import orchestrator_core
from app.orchestrator.llm_adapter import llm_adapter
from app.seed.seed_data import seed_all_if_empty
from app.tools.plugins import register_builtin_plugins
from app.tools.registry import tool_registry


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    register_builtin_plugins(tool_registry)
    db = SessionLocal()
    try:
        seed_all_if_empty(db)
        tool_registry.sync_with_db(db)
        rag_engine.rebuild_index(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title=settings.app_name,
    version=settings.app_version,
    description="基于 openCHA 参考架构与国家标准 GB/Z 242—2026（FastAPI + LangGraph + PostgreSQL/ChromaDB/Redis + MCP）",
    lifespan=lifespan,
)

app.add_middleware(ProductionGatewayMiddleware)
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(settings.cors_allow_origins),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_routes.router)
app.include_router(patient_routes.router)
app.include_router(chat_routes.router)
app.include_router(trace_routes.router)
app.include_router(tool_routes.router)
app.include_router(report_routes.router)
app.include_router(metrics_routes.router)


@app.get("/api/health", tags=["System"])
def health_probe():
    return {
        "status": "ok",
        "service": settings.app_name,
        "version": settings.app_version,
        "orchestrator": "langgraph_stategraph",
        "checkpointer": orchestrator_core.checkpointer.stats(),
        "llm_mode": llm_adapter.active_mode_label(),
        "llm_planner_enabled": settings.llm_planner_enabled,
        "middleware": {
            "database": active_db_backend,
            "cache": cache_adapter.backend_name,
            "rate_limiter": rate_limiter.backend_name,
            "field_encryption": "aes_256_gcm_v1",
            "vector_store": rag_engine.backend_name,
            "embedding_model": getattr(rag_engine, "embedding_backend", "deterministic"),
            "vector_docs": rag_engine.count(),
            "mcp_enabled": True,
        },
        "registered_tools": [t.name for t in tool_registry.all_tools()],
    }

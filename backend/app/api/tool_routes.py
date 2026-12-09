"""Microkernel Plugin Governance, Remote HTTP/Webhook & MCP JSON-RPC 2.0 Adapter Endpoints (UC_07 / C11)."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.gateway.audit import log_security_event
from app.gateway.auth import get_current_user, require_admin
from app.models.database import get_db
from app.models.entities import User
from app.models.schemas import (
    MCPServerRegisterRequest,
    RemoteToolRegisterRequest,
    ToolMetadataOut,
    ToolToggleRequest,
)
from app.tools.mcp_adapter import (
    RemoteHTTPHealthTool,
    discover_mcp_server_tools,
    handle_demo_mcp_jsonrpc,
)
from app.tools.registry import tool_registry

router = APIRouter(tags=["Microkernel Plugins & MCP"])


@router.get("/api/tools", response_model=list[ToolMetadataOut])
def list_registered_tools(
    _user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return tool_registry.list_metadata(db)


@router.patch("/api/tools/{tool_name}")
def toggle_tool_enabled(
    tool_name: str,
    req: ToolToggleRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    try:
        cfg = tool_registry.set_enabled(db, tool_name, req.enabled)
    except KeyError:
        raise HTTPException(status_code=404, detail=f"未注册的工具插件：{tool_name}")
    log_security_event("TOOL_TOGGLE", admin.username, f"tool={tool_name} enabled={req.enabled}")
    return {
        "tool_name": cfg.tool_name,
        "enabled": cfg.enabled,
        "message": f"插件 {cfg.display_name} 已{'启用' if cfg.enabled else '禁用'}",
    }


@router.post("/api/tools/register-remote")
def register_remote_http_tool(
    req: RemoteToolRegisterRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Dynamically register an external HTTP/Webhook tool into the microkernel without code changes."""
    try:
        plugin = RemoteHTTPHealthTool(
            name=req.tool_name,
            display_name=req.display_name,
            skill_group=req.skill_group,
            description=req.description,
            endpoint_url=req.endpoint_url,
            timeout_sec=req.timeout_sec,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc))

    tool_registry.register(plugin)
    tool_registry.sync_with_db(db)
    log_security_event("REMOTE_TOOL_REGISTERED", admin.username, f"tool={req.tool_name} url={req.endpoint_url}")
    return {"message": f"远程 HTTP 插件 {req.display_name} 已动态注册至微内核", "tool_name": req.tool_name}


@router.post("/api/tools/register-mcp")
async def register_mcp_server_tools(
    req: MCPServerRegisterRequest,
    admin: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    """Discover and hot-register tools from an external (or built-in demo) MCP JSON-RPC 2.0 server."""
    try:
        proxies = await discover_mcp_server_tools(
            mcp_server_url=req.mcp_server_url,
            inprocess_demo=req.inprocess_demo or req.mcp_server_url.strip() == "/api/mcp/demo",
            transport=req.transport,
        )
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"MCP 服务握手或工具发现失败：{exc}")

    names: list[str] = []
    transports: list[str] = []
    for p in proxies:
        tool_registry.register(p)
        names.append(p.name)
        transports.append(p.transport)
    tool_registry.sync_with_db(db)
    transport_used = transports[0] if transports else req.transport
    log_security_event("MCP_TOOLS_DISCOVERED", admin.username, f"server={req.mcp_server_url} transport={transport_used} tools={names}")
    return {
        "message": f"成功通过 MCP ({transport_used}) 协议发现并热注册 {len(names)} 个临床专科工具",
        "discovered_tools": names,
        "transport": transport_used,
    }


@router.post("/api/mcp/demo")
async def demo_mcp_server_endpoint(payload: dict[str, Any]):
    """Standards-compliant built-in Demo MCP JSON-RPC 2.0 server (initialize / tools/list / tools/call)."""
    return handle_demo_mcp_jsonrpc(payload)

"""Model Context Protocol (MCP) Client Adapter supporting Official Stdio Subprocess, Streamable HTTP, & Loopback Demo (C11b / P1-2)."""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path
from typing import Any
from urllib.parse import urlparse

import httpx
from mcp import ClientSession, types as mcp_types
from mcp.client.stdio import StdioServerParameters, stdio_client

from app.models.entities import Patient
from app.tools.base import BaseHealthTool, ToolContext, ToolResult

MCP_PROTOCOL_VERSION = "2024-11-05"
STANDALONE_MCP_SERVER_SCRIPT = (
    Path(__file__).resolve().parents[3] / "mcp-server" / "clinical_mcp_server.py"
)

MCP_TOOL_DISPLAY_NAMES = {
    "bmi_cvd_risk_calculator": "心血管10年综合风险评估 (MCP)",
    "egfr_ckd_calculator": "CKD-EPI 肾小球滤过率评估 (MCP)",
    "dash_sodium_budget_planner": "DASH 高血压限盐预算规划 (MCP)",
}


def _validate_http_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("仅允许合法的 http:// 或 https:// 远程工具端点地址")
    return url


def _extract_creatinine_from_query(query: str) -> float | None:
    """Extract numeric serum creatinine value (umol/L) from sanitized query if present."""
    m = re.search(r"(?:肌酐|血肌酐|Scr|creatinine)[^0-9]{0,6}(\d{2,3}(?:\.\d{1,2})?)", query, re.IGNORECASE)
    if m:
        val = float(m.group(1))
        if 25.0 <= val <= 1500.0:
            return val
    return None


class RemoteHTTPHealthTool(BaseHealthTool):
    """Microkernel adapter wrapping any external REST/Webhook health model endpoint."""

    protocol = "http_webhook"

    def __init__(
        self,
        name: str,
        display_name: str,
        skill_group: str,
        description: str,
        endpoint_url: str,
        input_schema: dict[str, Any] | None = None,
        timeout_sec: float = 4.0,
    ):
        self.name = name
        self.display_name = display_name
        self.skill_group = skill_group
        self.description = description
        self.source_endpoint = _validate_http_url(endpoint_url)
        self.input_schema = input_schema or {"type": "object", "properties": {"query": {"type": "string"}}}
        self.timeout_sec = timeout_sec

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        payload = {
            "tool": self.name,
            "sanitized_query": ctx.sanitized_query,
            "params": params,
        }
        async with httpx.AsyncClient(timeout=self.timeout_sec) as client:
            resp = await client.post(self.source_endpoint, json=payload)
            resp.raise_for_status()
            data = resp.json()
        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            protocol=self.protocol,
            status="success",
            summary=str(data.get("summary") or f"远程 HTTP 插件 {self.display_name} 调用成功"),
            data=data if isinstance(data, dict) else {"result": data},
            citations=data.get("citations", []) if isinstance(data, dict) else [],
        )


# ==================== Built-in Standards-Compliant Demo MCP Server Logic ====================
# Preserved as lightweight in-process loopback for zero-dependency demos & backward compatibility.

DEMO_MCP_TOOLS: list[mcp_types.Tool] = [
    mcp_types.Tool(
        name="bmi_cvd_risk_calculator",
        description="基于年龄、血压趋势、糖尿病史及睡眠特征评估 10 年心血管综合代谢风险等级（遵循 MCP JSON-RPC 2.0 标准协议）。",
        inputSchema={
            "type": "object",
            "properties": {
                "age": {"type": "integer", "description": "患者年龄"},
                "systolic_bp": {"type": "number", "description": "近期收缩压均值(mmHg)"},
                "has_diabetes": {"type": "boolean", "description": "是否合并2型糖尿病"},
                "avg_sleep_hours": {"type": "number", "description": "平均夜间睡眠时长(小时)"},
            },
        },
    )
]


def handle_demo_mcp_jsonrpc(request_body: dict[str, Any]) -> dict[str, Any]:
    """Process a standard MCP JSON-RPC 2.0 request (initialize, tools/list, tools/call)."""
    req_id = request_body.get("id", 1)
    method = request_body.get("method", "")
    params = request_body.get("params") or {}

    if method == "initialize":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "protocolVersion": MCP_PROTOCOL_VERSION,
                "serverInfo": {"name": "opencha-clinical-mcp-server", "version": "1.0.0"},
                "capabilities": {"tools": {}},
            },
        }

    if method == "tools/list":
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {"tools": [t.model_dump(mode="json") for t in DEMO_MCP_TOOLS]},
        }

    if method == "tools/call":
        t_name = params.get("name")
        args = params.get("arguments") or {}
        if t_name != "bmi_cvd_risk_calculator":
            return {
                "jsonrpc": "2.0",
                "id": req_id,
                "error": {"code": -32601, "message": f"Unknown MCP tool: {t_name}"},
            }
        age = int(args.get("age", 55))
        sbp = float(args.get("systolic_bp", 135.0))
        has_dm = bool(args.get("has_diabetes", False))
        slp = float(args.get("avg_sleep_hours", 6.5))

        score = 2.0
        factors: list[str] = []
        if age >= 55:
            score += 3.5
            factors.append(f"年龄因素({age}岁)")
        if sbp >= 140:
            score += 5.2
            factors.append(f"收缩压偏高({sbp:.1f}mmHg)")
        elif sbp >= 130:
            score += 2.4
            factors.append(f"收缩压正常高值({sbp:.1f}mmHg)")
        if has_dm:
            score += 4.8
            factors.append("合并2型糖尿病")
        if slp < 6.0:
            score += 1.8
            factors.append(f"慢性睡眠不足({slp:.1f}h)")

        risk_pct = round(min(38.0, score), 1)
        tier = "高危 (≥10%)" if risk_pct >= 10.0 else ("中危 (5%~9.9%)" if risk_pct >= 5.0 else "低危 (<5%)")
        summary_text = (
            f"MCP 专科评估：估算 10 年心血管综合风险约 {risk_pct}%（分层：{tier}），"
            f"主要驱动因子：{'、'.join(factors) or '无明显高危因子'} [G-DM-06]。"
        )
        structured = {
            "ten_year_cvd_risk_pct": risk_pct,
            "risk_tier": tier,
            "contributing_factors": factors,
            "citations": ["G-DM-06"],
            "summary": summary_text,
        }
        return {
            "jsonrpc": "2.0",
            "id": req_id,
            "result": {
                "content": [{"type": "text", "text": summary_text}],
                "structuredContent": structured,
                "isError": False,
            },
        }

    return {
        "jsonrpc": "2.0",
        "id": req_id,
        "error": {"code": -32601, "message": f"Method not found: {method}"},
    }


# ==================== Official Cross-Process MCP Stdio Client Helpers ====================

def _parse_mcp_call_result(call_res: Any, tool_name: str, endpoint: str) -> tuple[str, dict[str, Any], list[str]]:
    structured = getattr(call_res, "structuredContent", None) or {}
    content_blocks = getattr(call_res, "content", None) or []
    text_items: list[str] = []
    for blk in content_blocks:
        txt = getattr(blk, "text", None) if not isinstance(blk, dict) else blk.get("text")
        if txt:
            text_items.append(str(txt))

    if not structured and text_items:
        try:
            parsed = json.loads(text_items[0])
            if isinstance(parsed, dict):
                structured = parsed
        except Exception:
            pass

    if isinstance(structured, dict) and "result" in structured and isinstance(structured["result"], dict):
        structured = structured["result"]

    data = dict(structured) if isinstance(structured, dict) else {}
    summary = str(data.get("summary") or (text_items[0] if text_items else f"MCP 工具 {tool_name} 执行成功"))
    citations = list(data.get("citations") or [])
    data.setdefault("mcp_server", endpoint)
    return summary, data, citations


async def list_tools_via_stdio(script_path: Path | None = None) -> tuple[str, list[dict[str, Any]]]:
    """Launch standalone FastMCP server subprocess and run official MCP initialize + list_tools."""
    target = script_path or STANDALONE_MCP_SERVER_SCRIPT
    if not target.exists():
        raise FileNotFoundError(f"独立进程 FastMCP 服务脚本不存在: {target}")

    server_params = StdioServerParameters(
        command=sys.executable,
        args=[str(target), "--transport", "stdio"],
    )
    async with stdio_client(server_params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            init_res = await session.initialize()
            tools_res = await session.list_tools()
            server_name = getattr(getattr(init_res, "serverInfo", None), "name", "fastmcp-stdio-server")
            tool_dicts = [t.model_dump(mode="json") for t in tools_res.tools]
            return server_name, tool_dicts


async def call_tool_via_stdio(
    tool_name: str,
    arguments: dict[str, Any],
    script_path: Path | None = None,
) -> tuple[str, dict[str, Any], list[str]]:
    """Invoke a tool on the standalone FastMCP server process over official MCP stdio transport."""
    target = script_path or STANDALONE_MCP_SERVER_SCRIPT
    if not target.exists():
        raise FileNotFoundError(f"独立进程 FastMCP 服务脚本不存在: {target}")

    server_params = StdioServerParameters(
        command=sys.executable,
        args=[str(target), "--transport", "stdio"],
    )
    async with stdio_client(server_params) as (read_stream, write_stream):
        async with ClientSession(read_stream, write_stream) as session:
            await session.initialize()
            call_res = await session.call_tool(tool_name, arguments=arguments)
            if getattr(call_res, "isError", False):
                raise RuntimeError(f"FastMCP Stdio 工具返回错误: {call_res.content}")
            summary, data, citations = _parse_mcp_call_result(
                call_res, tool_name, f"stdio://{target.name}"
            )
            data["mcp_transport"] = "stdio_subprocess"
            data["client_pid"] = os.getpid()
            return summary, data, citations


class MCPToolProxy(BaseHealthTool):
    """Standard Model Context Protocol (MCP) client proxy supporting stdio subprocess, HTTP/Streamable-HTTP, & loopback demo."""

    protocol = "mcp_jsonrpc"

    def __init__(
        self,
        name: str,
        display_name: str,
        description: str,
        mcp_server_url: str,
        input_schema: dict[str, Any],
        skill_group: str = "专科风险(MCP)",
        timeout_sec: float = 6.0,
        use_inprocess_demo: bool = False,
        transport: str = "auto",
        stdio_script_path: Path | None = None,
    ):
        self.name = name
        self.display_name = display_name
        self.skill_group = skill_group
        self.description = description
        self.source_endpoint = mcp_server_url
        self.input_schema = input_schema
        self.timeout_sec = timeout_sec
        self._use_inprocess_demo = use_inprocess_demo
        self._stdio_script_path = stdio_script_path or STANDALONE_MCP_SERVER_SCRIPT
        if transport == "auto":
            if use_inprocess_demo:
                self.transport = "inprocess_demo"
            elif mcp_server_url.startswith("stdio://"):
                self.transport = "stdio"
            else:
                self.transport = "http"
        else:
            self.transport = transport

    def _enrich_anonymized_arguments(self, params: dict[str, Any], ctx: ToolContext) -> dict[str, Any]:
        """Inject strictly anonymized numerical features from EHR/trend stage (zero raw PII)."""
        call_args = dict(params)
        patient = ctx.db.get(Patient, ctx.patient_id) if ctx.db else None
        trend = ctx.stage_outputs.get("vitals_trend_analyzer", {})
        metrics = trend.get("metrics", {})
        conds = (patient.conditions or []) if patient else []

        if self.name == "bmi_cvd_risk_calculator":
            if patient:
                call_args.setdefault("age", patient.age)
                call_args.setdefault("has_diabetes", any("糖尿" in c for c in conds))
            if metrics:
                call_args.setdefault("systolic_bp", metrics.get("systolic_bp", {}).get("mean", 135.0))
                call_args.setdefault("avg_sleep_hours", metrics.get("sleep_hours", {}).get("mean", 6.5))

        elif self.name == "egfr_ckd_calculator":
            if patient:
                call_args.setdefault("age", patient.age)
                call_args.setdefault("gender", patient.gender)
            extracted_scr = _extract_creatinine_from_query(ctx.sanitized_query)
            if extracted_scr is not None:
                call_args.setdefault("serum_creatinine_umol_l", extracted_scr)
            else:
                call_args.setdefault("serum_creatinine_umol_l", 84.0)

        elif self.name == "dash_sodium_budget_planner":
            if metrics:
                call_args.setdefault("systolic_bp", metrics.get("systolic_bp", {}).get("mean", 138.0))
            if patient:
                call_args.setdefault("has_diabetes", any("糖尿" in c for c in conds))
                call_args.setdefault("has_ckd", any(("肾" in c or "CKD" in c) for c in conds))

        return call_args

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        call_args = self._enrich_anonymized_arguments(params, ctx)

        # Transport 1: Genuine cross-process FastMCP server via official `mcp.client.stdio`
        if self.transport == "stdio":
            summary, data, citations = await call_tool_via_stdio(
                tool_name=self.name,
                arguments=call_args,
                script_path=self._stdio_script_path,
            )
            return ToolResult(
                tool_name=self.name,
                display_name=self.display_name,
                skill_group=self.skill_group,
                protocol=self.protocol,
                status="success",
                summary=summary,
                data=data,
                citations=citations,
            )

        # Transport 2 & 3: In-process Demo Loopback or Remote HTTP JSON-RPC 2.0 / Streamable HTTP
        rpc_payload = {
            "jsonrpc": "2.0",
            "id": f"call_{self.name}",
            "method": "tools/call",
            "params": {"name": self.name, "arguments": call_args},
        }

        if self.transport == "inprocess_demo" or self._use_inprocess_demo:
            rpc_resp = handle_demo_mcp_jsonrpc(rpc_payload)
        else:
            headers = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
            async with httpx.AsyncClient(timeout=self.timeout_sec) as client:
                r = await client.post(self.source_endpoint, json=rpc_payload, headers=headers)
                r.raise_for_status()
                rpc_resp = r.json()

        if "error" in rpc_resp:
            raise RuntimeError(rpc_resp["error"].get("message", "MCP JSON-RPC Error"))

        result_obj = rpc_resp.get("result") or {}
        structured = result_obj.get("structuredContent") or {}
        content_blocks = result_obj.get("content") or []
        if not structured and content_blocks and isinstance(content_blocks[0], dict):
            try:
                parsed = json.loads(content_blocks[0].get("text", ""))
                if isinstance(parsed, dict):
                    structured = parsed
            except Exception:
                pass

        text_summary = structured.get("summary") or (
            content_blocks[0].get("text") if content_blocks else f"MCP 工具 {self.name} 执行成功"
        )
        data = dict(structured) if isinstance(structured, dict) else {"content": content_blocks}
        data.setdefault("mcp_server", self.source_endpoint)
        data.setdefault("mcp_transport", self.transport)
        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            protocol=self.protocol,
            status="success",
            summary=str(text_summary),
            data=data,
            citations=list(data.get("citations") or []),
        )


async def discover_mcp_server_tools(
    mcp_server_url: str,
    inprocess_demo: bool = False,
    transport: str = "auto",
) -> list[MCPToolProxy]:
    """Perform MCP initialize + tools/list handshake over Stdio subprocess, HTTP, or Demo Loopback."""
    resolved_transport = transport
    if resolved_transport == "auto":
        if inprocess_demo or mcp_server_url.strip() == "/api/mcp/demo":
            resolved_transport = "inprocess_demo"
        elif mcp_server_url.strip().startswith("stdio://"):
            resolved_transport = "stdio"
        else:
            resolved_transport = "http"

    if resolved_transport == "stdio":
        _server_name, raw_tools = await list_tools_via_stdio(STANDALONE_MCP_SERVER_SCRIPT)
        endpoint_label = f"stdio://{STANDALONE_MCP_SERVER_SCRIPT.name}"
        proxies: list[MCPToolProxy] = []
        for t in raw_tools:
            t_name = t["name"]
            display = MCP_TOOL_DISPLAY_NAMES.get(t_name, f"{t_name} (MCP)")
            proxies.append(
                MCPToolProxy(
                    name=t_name,
                    display_name=display,
                    description=t.get("description") or "外部独立进程 FastMCP 临床专科工具",
                    mcp_server_url=endpoint_label,
                    input_schema=t.get("inputSchema", {"type": "object", "properties": {}}),
                    timeout_sec=10.0,
                    transport="stdio",
                    stdio_script_path=STANDALONE_MCP_SERVER_SCRIPT,
                )
            )
        return proxies

    if resolved_transport == "http":
        _validate_http_url(mcp_server_url)

    async def _rpc(method: str, extra_params: dict[str, Any] | None = None) -> dict[str, Any]:
        req = {"jsonrpc": "2.0", "id": method, "method": method, "params": extra_params or {}}
        if resolved_transport == "inprocess_demo":
            return handle_demo_mcp_jsonrpc(req)
        headers = {"Accept": "application/json, text/event-stream", "Content-Type": "application/json"}
        async with httpx.AsyncClient(timeout=5.0) as client:
            r = await client.post(mcp_server_url, json=req, headers=headers)
            r.raise_for_status()
            return r.json()

    await _rpc(
        "initialize",
        {
            "protocolVersion": MCP_PROTOCOL_VERSION,
            "capabilities": {},
            "clientInfo": {"name": "opencha-cn-client", "version": "2.0.0"},
        },
    )
    tools_resp = await _rpc("tools/list")
    raw_tools = (tools_resp.get("result") or {}).get("tools") or []

    proxies = []
    for t in raw_tools:
        t_name = t["name"]
        display = MCP_TOOL_DISPLAY_NAMES.get(t_name, f"{t_name} (MCP)")
        proxies.append(
            MCPToolProxy(
                name=t_name,
                display_name=display,
                description=t.get("description", "外部 MCP 协议工具"),
                mcp_server_url=mcp_server_url,
                input_schema=t.get("inputSchema", {"type": "object", "properties": {}}),
                use_inprocess_demo=(resolved_transport == "inprocess_demo"),
                transport=resolved_transport,
            )
        )
    return proxies

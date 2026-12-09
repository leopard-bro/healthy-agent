"""Unified BaseHealthTool microkernel contract + LangChain StructuredTool bridge (C11 / ADD_D1)."""
from __future__ import annotations

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from typing import Any

from langchain_core.tools import StructuredTool
from sqlalchemy.orm import Session


@dataclass
class ToolContext:
    db: Session
    patient_id: str
    session_id: str
    sanitized_query: str
    stage_outputs: dict[str, Any] = field(default_factory=dict)


@dataclass
class ToolResult:
    tool_name: str
    display_name: str
    skill_group: str
    status: str  # success | degraded | disabled | error
    summary: str
    data: dict[str, Any] = field(default_factory=dict)
    citations: list[str] = field(default_factory=list)
    duration_ms: int = 0
    retries: int = 0
    protocol: str = "builtin"  # builtin | mcp_jsonrpc | http_webhook
    error_message: str | None = None

    def to_trace_dict(self) -> dict[str, Any]:
        """Truncated, privacy-safe snapshot suitable for Execution Trace persistence (ATAM R5 / T4)."""
        return {
            "tool_name": self.tool_name,
            "display_name": self.display_name,
            "skill_group": self.skill_group,
            "protocol": self.protocol,
            "status": self.status,
            "summary": self.summary,
            "citations": self.citations,
            "duration_ms": self.duration_ms,
            "retries": self.retries,
            "error_message": self.error_message,
            "data_preview": _compact_preview(self.data),
        }


def _compact_preview(obj: Any, max_str: int = 240) -> Any:
    if isinstance(obj, str):
        return obj if len(obj) <= max_str else obj[:max_str] + "..."
    if isinstance(obj, list):
        return [_compact_preview(x, max_str) for x in obj[:6]]
    if isinstance(obj, dict):
        return {k: _compact_preview(v, max_str) for k, v in list(obj.items())[:12]}
    return obj


class BaseHealthTool(ABC):
    """All built-in, remote HTTP, and MCP health plugins implement this unified contract."""

    name: str = ""
    display_name: str = ""
    skill_group: str = ""  # 数据感知 | 本地计算 | 医学循证 | 用药安全 | 报告合成 | 专科风险(MCP)
    description: str = ""
    protocol: str = "builtin"  # builtin | mcp_jsonrpc | http_webhook
    source_endpoint: str | None = None
    timeout_sec: float = 4.0
    input_schema: dict[str, Any] = {"type": "object", "properties": {}}

    @abstractmethod
    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        raise NotImplementedError

    def to_langchain_tool(self, ctx: ToolContext) -> StructuredTool:
        """Bidirectional bridge exposing any microkernel plugin as a native LangChain/LangGraph StructuredTool."""
        tool_ref = self

        async def _coro(**kwargs: Any) -> dict[str, Any]:
            res = await tool_ref.execute(kwargs, ctx)
            return res.to_trace_dict()

        return StructuredTool.from_function(
            coroutine=_coro,
            name=self.name,
            description=f"[{self.skill_group}/{self.protocol}] {self.description}",
        )

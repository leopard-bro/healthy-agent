"""Dynamic ToolRegistry, SkillRouter, and LangChain StructuredTool exporter (C11 / UC_07 / ATAM T3)."""
from __future__ import annotations

from langchain_core.tools import StructuredTool
from sqlalchemy.orm import Session

from app.models.entities import ToolConfig
from app.tools.base import BaseHealthTool, ToolContext


class ToolRegistry:
    def __init__(self):
        self._tools: dict[str, BaseHealthTool] = {}

    def register(self, tool: BaseHealthTool) -> None:
        if not tool.name or not isinstance(tool.input_schema, dict):
            raise ValueError(f"工具插件契约校验失败：缺少合法 name 或 input_schema ({tool})")
        self._tools[tool.name] = tool

    def get(self, tool_name: str) -> BaseHealthTool | None:
        return self._tools.get(tool_name)

    def all_tools(self) -> list[BaseHealthTool]:
        return list(self._tools.values())

    def sync_with_db(self, db: Session) -> None:
        """Persist registered tool descriptors into tool_configs table while preserving admin toggle state."""
        for t in self._tools.values():
            cfg = db.get(ToolConfig, t.name)
            if cfg is None:
                db.add(
                    ToolConfig(
                        tool_name=t.name,
                        skill_group=t.skill_group,
                        display_name=t.display_name,
                        description=t.description,
                        enabled=True,
                        timeout_sec=t.timeout_sec,
                    )
                )
            else:
                cfg.skill_group = t.skill_group
                cfg.display_name = t.display_name
                cfg.description = t.description
        db.commit()

    def is_enabled(self, db: Session, tool_name: str) -> bool:
        cfg = db.get(ToolConfig, tool_name)
        return True if cfg is None else bool(cfg.enabled)

    def set_enabled(self, db: Session, tool_name: str, enabled: bool) -> ToolConfig:
        if tool_name not in self._tools:
            raise KeyError(f"未注册的工具：{tool_name}")
        cfg = db.get(ToolConfig, tool_name)
        if cfg is None:
            self.sync_with_db(db)
            cfg = db.get(ToolConfig, tool_name)
        cfg.enabled = enabled
        db.add(cfg)
        db.commit()
        db.refresh(cfg)
        return cfg

    def record_metrics(self, db: Session, tool_name: str, duration_ms: int) -> None:
        cfg = db.get(ToolConfig, tool_name)
        if cfg:
            prev_n = cfg.call_count or 0
            prev_avg = cfg.avg_latency_ms or 0.0
            new_n = prev_n + 1
            cfg.call_count = new_n
            cfg.avg_latency_ms = round((prev_avg * prev_n + duration_ms) / new_n, 2)
            db.add(cfg)

    def list_metadata(self, db: Session) -> list[dict]:
        self.sync_with_db(db)
        out = []
        for t in self._tools.values():
            cfg = db.get(ToolConfig, t.name)
            out.append(
                {
                    "tool_name": t.name,
                    "display_name": t.display_name,
                    "skill_group": t.skill_group,
                    "protocol": t.protocol,
                    "source_endpoint": t.source_endpoint,
                    "description": t.description,
                    "enabled": cfg.enabled if cfg else True,
                    "timeout_sec": cfg.timeout_sec if cfg else t.timeout_sec,
                    "call_count": cfg.call_count if cfg else 0,
                    "avg_latency_ms": cfg.avg_latency_ms if cfg else 0.0,
                    "input_schema": t.input_schema,
                }
            )
        return out

    def get_enabled_tools(self, db: Session) -> list[BaseHealthTool]:
        return [t for t in self._tools.values() if self.is_enabled(db, t.name)]

    def list_enabled_descriptors(self, db: Session) -> list[dict]:
        return [
            {
                "name": t.name,
                "display_name": t.display_name,
                "skill_group": t.skill_group,
                "protocol": t.protocol,
                "description": t.description,
            }
            for t in self.get_enabled_tools(db)
        ]

    def route_by_skill_groups(self, db: Session, skill_groups: list[str]) -> list[BaseHealthTool]:
        """Two-tier SkillRouter (ATAM T3 / R4): narrow candidate tools to matched skill domains."""
        return [
            t
            for t in self._tools.values()
            if (not skill_groups or t.skill_group in skill_groups) and self.is_enabled(db, t.name)
        ]

    def export_langchain_tools(self, db: Session, ctx: ToolContext) -> list[StructuredTool]:
        """Export all currently enabled microkernel tools as LangChain StructuredTool instances."""
        return [t.to_langchain_tool(ctx) for t in self._tools.values() if self.is_enabled(db, t.name)]


tool_registry = ToolRegistry()

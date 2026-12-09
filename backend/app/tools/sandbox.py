"""Async ExecutionSandbox with asyncio.gather parallelism, timeout isolation & backoff retry (C11 / QA_01 / QA_03)."""
from __future__ import annotations

import asyncio
import time
from typing import Any

from app.tools.base import BaseHealthTool, ToolContext, ToolResult
from app.tools.registry import ToolRegistry


class ExecutionSandbox:
    def __init__(self, registry: ToolRegistry, max_retries: int = 2):
        self.registry = registry
        self.max_retries = max_retries

    async def execute_one(
        self,
        tool_name: str,
        params: dict[str, Any],
        ctx: ToolContext,
    ) -> ToolResult:
        tool: BaseHealthTool | None = self.registry.get(tool_name)
        if tool is None:
            return ToolResult(
                tool_name=tool_name,
                display_name=tool_name,
                skill_group="未知",
                status="error",
                summary=f"工具 {tool_name} 未在微内核注册",
                error_message="ToolNotFound",
            )

        if not self.registry.is_enabled(ctx.db, tool_name):
            return ToolResult(
                tool_name=tool.name,
                display_name=tool.display_name,
                skill_group=tool.skill_group,
                status="disabled",
                summary=f"工具 {tool.display_name} 当前已被管理员禁用，已自动局部降级跳过",
                error_message="ToolDisabledByAdmin",
            )

        t0 = time.perf_counter()
        last_err: str | None = None
        for attempt in range(self.max_retries + 1):
            try:
                res = await asyncio.wait_for(tool.execute(params, ctx), timeout=tool.timeout_sec)
                elapsed = max(1, int((time.perf_counter() - t0) * 1000))
                res.duration_ms = elapsed
                res.retries = attempt
                self.registry.record_metrics(ctx.db, tool.name, elapsed)
                return res
            except asyncio.TimeoutError:
                last_err = f"执行超时（超过 {tool.timeout_sec}s）"
            except Exception as exc:
                last_err = str(exc)

            if attempt < self.max_retries:
                await asyncio.sleep(0.15 * (2**attempt))

        elapsed = max(1, int((time.perf_counter() - t0) * 1000))
        return ToolResult(
            tool_name=tool.name,
            display_name=tool.display_name,
            skill_group=tool.skill_group,
            status="degraded",
            summary=f"工具 {tool.display_name} 重试 {self.max_retries} 次后降级（{last_err}）",
            duration_ms=elapsed,
            retries=self.max_retries,
            error_message=last_err,
        )

    async def execute_stage(
        self,
        tasks: list[dict[str, Any]],
        ctx: ToolContext,
        parallel: bool = True,
    ) -> list[ToolResult]:
        if parallel and len(tasks) > 1:
            coros = [self.execute_one(t["tool"], t.get("params", {}), ctx) for t in tasks]
            return list(await asyncio.gather(*coros))
        results: list[ToolResult] = []
        for t in tasks:
            results.append(await self.execute_one(t["tool"], t.get("params", {}), ctx))
        return results

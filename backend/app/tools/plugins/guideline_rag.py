"""Plugin T03: Local Authoritative Clinical Guideline Hybrid RAG Tool (ATAM R1 / S4)."""
from __future__ import annotations

from typing import Any

from app.memory.rag_engine import rag_engine
from app.tools.base import BaseHealthTool, ToolContext, ToolResult


class ClinicalGuidelineRAGTool(BaseHealthTool):
    name = "clinical_guideline_rag"
    display_name = "本地权威临床指南 RAG 检索"
    skill_group = "医学循证"
    description = "基于本地权威慢病诊疗指南知识库（高血压/2型糖尿病/睡眠/用药安全）执行混合检索，返回带出处编号的循证依据，低于阈值则拒答。"
    timeout_sec = 3.0
    input_schema = {
        "type": "object",
        "properties": {
            "query": {"type": "string", "description": "临床检索关键词"},
            "top_k": {"type": "integer", "default": 3},
            "categories": {"type": "array", "items": {"type": "string"}},
        },
    }

    async def execute(self, params: dict[str, Any], ctx: ToolContext) -> ToolResult:
        query = params.get("query") or ctx.sanitized_query
        top_k = int(params.get("top_k", 3))
        categories = params.get("categories") or None

        hits = rag_engine.search(ctx.db, query=query, top_k=top_k, categories=categories)
        if not hits:
            return ToolResult(
                tool_name=self.name,
                display_name=self.display_name,
                skill_group=self.skill_group,
                status="degraded",
                summary="本地临床指南库未检索到高于相关性阈值（0.25）的循证片段，将触发谨慎拒答提示",
                data={"hits": [], "coverage_gap": True},
                citations=[],
            )

        codes = [h["code"] for h in hits]
        summary = f"命中 {len(hits)} 条权威临床指南证据（{', '.join(codes)}，最高相关性 {hits[0]['score']:.2f}）"
        return ToolResult(
            tool_name=self.name,
            display_name=self.display_name,
            skill_group=self.skill_group,
            status="success",
            summary=summary,
            data={"hits": hits, "coverage_gap": False},
            citations=codes,
        )

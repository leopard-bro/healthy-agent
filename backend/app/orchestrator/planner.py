"""Multi-stage DAG Task Planner with parallel no-dependency scheduling (C08 / GB/Z 242 6.2.4 / ADD_D2)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from sqlalchemy.orm import Session

from app.orchestrator.intent_clarifier import IntentAnalysis
from app.tools.registry import ToolRegistry


@dataclass
class PlanStage:
    stage: int
    label: str
    parallel: bool
    tasks: list[dict[str, Any]] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return {
            "stage": self.stage,
            "label": self.label,
            "parallel": self.parallel,
            "tools": [t["tool"] for t in self.tasks],
        }


class TaskDAGPlanner:
    """Builds a 2-stage execution DAG respecting LLM dynamic tool selection, dependency topology, and tool availability."""

    def __init__(self, registry: ToolRegistry):
        self.registry = registry

    def build_plan(self, db: Session, intent: IntentAnalysis, sanitized_query: str) -> list[PlanStage]:
        enabled_tools = {t.name for t in self.registry.get_enabled_tools(db)}

        # If LLM Structured Output selected concrete tools, validate against enabled tools & enforce dependency closure
        if intent.selected_tools:
            chosen = {t for t in intent.selected_tools if t in enabled_tools}
            # Dependency closure: stage-2 analytical/report/MCP tools require EHR vitals first
            if (
                chosen
                & {
                    "vitals_trend_analyzer",
                    "health_report_generator",
                    "bmi_cvd_risk_calculator",
                    "egfr_ckd_calculator",
                    "dash_sodium_budget_planner",
                }
            ) and ("ehr_vitals_query" in enabled_tools):
                chosen.add("ehr_vitals_query")
            if "health_report_generator" in chosen and "vitals_trend_analyzer" in enabled_tools:
                chosen.add("vitals_trend_analyzer")
            if not chosen and "clinical_guideline_rag" in enabled_tools:
                chosen.add("clinical_guideline_rag")
        else:
            chosen = {t.name for t in self.registry.route_by_skill_groups(db, intent.skill_groups)}

        stage1_tasks: list[dict[str, Any]] = []
        stage2_tasks: list[dict[str, Any]] = []

        # Stage 1: Independent external/local data & knowledge retrieval (run in parallel!)
        if "ehr_vitals_query" in chosen and intent.intent_type != "emergency":
            stage1_tasks.append({"tool": "ehr_vitals_query", "params": {"days": intent.days_window}})

        if "clinical_guideline_rag" in chosen:
            stage1_tasks.append(
                {
                    "tool": "clinical_guideline_rag",
                    "params": {
                        "query": sanitized_query,
                        "top_k": 3,
                        "categories": intent.focus_categories,
                    },
                }
            )

        if "medication_interaction_checker" in chosen and (
            intent.selected_tools
            or intent.intent_type in ("vitals_analysis", "medication_safety", "report_generation")
        ):
            stage1_tasks.append({"tool": "medication_interaction_checker", "params": {"query": sanitized_query}})

        # Stage 2: Dependent deterministic computation, MCP risk scoring & report synthesis
        if "vitals_trend_analyzer" in chosen and "ehr_vitals_query" in chosen and (
            intent.selected_tools or intent.intent_type in ("vitals_analysis", "report_generation")
        ):
            stage2_tasks.append({"tool": "vitals_trend_analyzer", "params": {"focus_metric": "all"}})

        if "bmi_cvd_risk_calculator" in chosen and (
            "bmi_cvd_risk_calculator" in intent.selected_tools or "专科风险(MCP)" in intent.skill_groups
        ):
            stage2_tasks.append({"tool": "bmi_cvd_risk_calculator", "params": {}})

        if "egfr_ckd_calculator" in chosen and (
            "egfr_ckd_calculator" in intent.selected_tools
            or any(k in sanitized_query for k in ("肌酐", "eGFR", "egfr", "肾功能", "CKD"))
        ):
            stage2_tasks.append({"tool": "egfr_ckd_calculator", "params": {}})

        if "dash_sodium_budget_planner" in chosen and (
            "dash_sodium_budget_planner" in intent.selected_tools
            or any(k in sanitized_query for k in ("DASH", "dash", "限盐", "控钠", "食盐预算"))
        ):
            stage2_tasks.append({"tool": "dash_sodium_budget_planner", "params": {}})

        if "health_report_generator" in chosen and (
            "health_report_generator" in intent.selected_tools or intent.intent_type == "report_generation"
        ):
            stage2_tasks.append({"tool": "health_report_generator", "params": {"period_days": intent.days_window}})

        stages: list[PlanStage] = []
        if stage1_tasks:
            stages.append(
                PlanStage(
                    stage=1,
                    label="阶段 1：无依赖多源数据/指南/用药并行采集",
                    parallel=len(stage1_tasks) > 1,
                    tasks=stage1_tasks,
                )
            )
        if stage2_tasks:
            stages.append(
                PlanStage(
                    stage=2,
                    label="阶段 2：本地沙箱统计计算、MCP 专科风险与报告合成",
                    parallel=False,
                    tasks=stage2_tasks,
                )
            )
        return stages

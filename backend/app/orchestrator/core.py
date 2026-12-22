"""LangGraph StateGraph Cognitive Orchestrator with Persistent Checkpointer & interrupt() HITL (C09)."""
from __future__ import annotations

import re
import time
import uuid
from typing import Any, AsyncGenerator, TypedDict

from langchain_core.runnables import RunnableConfig
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from langgraph.types import Command, interrupt
from sqlalchemy.orm import Session

from app.gateway.pii_sanitizer import pii_sanitizer
from app.gateway.telemetry import telemetry
from app.memory.session_memory import session_memory
from app.models.entities import ChatMessage, ChatSession, ExecutionTrace, Patient, User, utcnow
from app.orchestrator.checkpointer import SQLAlchemyCheckpointSaver
from app.orchestrator.intent_clarifier import IntentAnalysis, intent_clarifier
from app.orchestrator.llm_adapter import llm_adapter
from app.orchestrator.planner import PlanStage, TaskDAGPlanner
from app.tools.base import ToolContext
from app.tools.registry import tool_registry
from app.tools.sandbox import ExecutionSandbox

DISCLAIMER_TEXT = (
    "\n\n---\n> **临床辅助免责声明**：本回复由 `openCHA-CN`（LangGraph 状态图协调器 + ChromaDB 临床循证）基于您的本地体征与权威指南辅助生成，"
    "仅供居家健康管理参考，不能替代执业医师临床诊断与处方决策。"
)


def _build_clean_session_title(sanitized_text: str, max_len: int = 26) -> str:
    """Turn a PII-sanitized user query into a readable, zero-PII, zero-placeholder session title."""
    cleaned = sanitized_text.strip()
    # Remove self-introduction & contact clauses containing PII placeholders
    cleaned = re.sub(
        r"(?:你好[，,。！!]?\s*)?(?:我叫|我是|本人|姓名[是为：:]?)\s*\[[A-Z0-9_]+\]",
        "",
        cleaned,
    )
    cleaned = re.sub(
        r"(?:我的)?(?:手机(?:号|号码)?|电话(?:号码)?|联系方式|身份证(?:号)?|医保卡(?:号)?|住院号|邮箱|住址|家住)[是为：:]?\s*\[[A-Z0-9_]+\]",
        "",
        cleaned,
    )
    # Remove any remaining placeholder tokens or truncated bracket fragments
    cleaned = re.sub(r"\[[A-Z0-9_]+\]", "", cleaned)
    cleaned = re.sub(r"\[[A-Z0-9_]*$", "", cleaned)
    # Normalize punctuation & whitespace
    cleaned = re.sub(r"[，,、；;：:\s]{2,}", "，", cleaned)
    cleaned = re.sub(r"^[，,。、；;：:\s]+", "", cleaned)
    cleaned = re.sub(r"[，,、；;：:\s]+$", "", cleaned).strip()
    if not cleaned:
        return "健康咨询"
    if len(cleaned) > max_len:
        return cleaned[:max_len].rstrip("，,、；;：: ") + "…"
    return cleaned


def _intent_to_dict(intent: IntentAnalysis) -> dict[str, Any]:
    return {
        "intent_type": intent.intent_type,
        "confidence": intent.confidence,
        "is_emergency": intent.is_emergency,
        "emergency_triggers": list(intent.emergency_triggers),
        "needs_clarification": intent.needs_clarification,
        "clarification_prompt": intent.clarification_prompt,
        "clarification_options": list(intent.clarification_options),
        "days_window": intent.days_window,
        "focus_categories": list(intent.focus_categories),
        "skill_groups": list(intent.skill_groups),
        "selected_tools": list(intent.selected_tools),
        "planner_mode": intent.planner_mode,
        "reasoning": intent.reasoning,
        "orchestration_engine": "LangGraph StateGraph (Checkpointer + HITL)",
    }


def _dict_to_intent(d: dict[str, Any]) -> IntentAnalysis:
    return IntentAnalysis(
        intent_type=d.get("intent_type", "vitals_analysis"),
        confidence=float(d.get("confidence", 0.9)),
        is_emergency=bool(d.get("is_emergency", False)),
        emergency_triggers=list(d.get("emergency_triggers") or []),
        needs_clarification=bool(d.get("needs_clarification", False)),
        clarification_prompt=d.get("clarification_prompt", ""),
        clarification_options=list(d.get("clarification_options") or []),
        days_window=int(d.get("days_window", 14)),
        focus_categories=list(d.get("focus_categories") or []),
        skill_groups=list(d.get("skill_groups") or []),
        selected_tools=list(d.get("selected_tools") or []),
        planner_mode=d.get("planner_mode", "rule_based"),
        reasoning=d.get("reasoning", ""),
    )


class ReflectionGuardrail:
    """Post-generation reflection check mitigating medical hallucination & unsafe claims (GB/Z 242 6.5.2 / QA_02)."""

    UNSAFE_PATTERNS = [
        (re.compile(r"(?:你|您)?(?:已经)?确诊(?:为|患有)"), "【护栏改写】从现有监测特征看存在相关风险提示（非临床确诊）"),
        (re.compile(r"(?:建议|可以)?(?:立刻|马上|直接)?停(?:服|用|掉)(?:降压|降糖|所有)?药"), "【护栏改写】请勿擅自停药，务必由主治医师评估后调整用药方案"),
        (re.compile(r"保证(?:能|可以)?根治"), "【护栏改写】有助于长期规范控制与改善"),
    ]

    def inspect_and_refine(
        self, draft: str, citations: list[str], engine_mode: str, fallback_reason: str | None
    ) -> tuple[str, dict[str, Any]]:
        refined = draft
        rewrites: list[str] = []
        for pattern, replacement in self.UNSAFE_PATTERNS:
            if pattern.search(refined):
                refined = pattern.sub(replacement, refined)
                rewrites.append(pattern.pattern)

        if fallback_reason:
            refined = f"> **运行态容错提示**：{fallback_reason}\n\n" + refined

        disclaimer_appended = False
        if "免责声明" not in refined:
            refined += DISCLAIMER_TEXT
            disclaimer_appended = True

        meta = {
            "passed": len(rewrites) == 0,
            "guardrail_rewrites": len(rewrites),
            "citations": sorted(set(citations)),
            "citation_count": len(set(citations)),
            "disclaimer_appended": disclaimer_appended,
            "engine_mode": engine_mode,
        }
        return refined, meta


class AgentGraphState(TypedDict, total=False):
    """Pure JSON-serializable LangGraph StateGraph schema (db & user passed via RunnableConfig)."""

    # Turn metadata
    patient_id: str
    session_id: str
    trace_id: str
    raw_message: str
    t_start: float
    hitl_confirm_high_risk: bool

    # Stage 1: PII Guard (mapping stored only in transient config, never persisted in checkpoint!)
    sanitized_text: str
    pii_summary: dict[str, Any]
    fail_closed: bool

    # Stage 2: Intent & HITL Clarification
    history: list[dict]
    intent_dict: dict[str, Any]
    clarification_resolved: bool
    hitl_resumed_from: str | None

    # Stage 3: DAG Plan (serializable task stages)
    plan_stages_data: list[dict[str, Any]]
    plan_dag_dicts: list[dict[str, Any]]

    # Stage 4: Microkernel & MCP Tool Execution + HITL High-Risk Confirm
    stage_outputs: dict[str, Any]
    tool_traces: list[dict[str, Any]]
    collected_citations: list[str]
    stage1_new_traces: list[dict[str, Any]]
    stage2_new_traces: list[dict[str, Any]]
    hitl_med_confirmed: bool
    hitl_aborted: bool

    # Stage 5: Synthesis & Reflection Guardrail
    draft_content: str
    engine_mode: str
    fallback_reason: str | None
    ttft_ms: int | None
    follow_ups: list[str]
    clarification_options: list[str]
    final_text: str
    reflection_meta: dict[str, Any]
    total_latency_ms: int


class OrchestratorCore:
    """Compiles and streams a persistent LangGraph StateGraph with real interrupt()/Command(resume=...) HITL."""

    def __init__(self):
        self.planner = TaskDAGPlanner(tool_registry)
        self.sandbox = ExecutionSandbox(tool_registry, max_retries=2)
        self.guardrail = ReflectionGuardrail()
        self.checkpointer = SQLAlchemyCheckpointSaver()
        self.graph = self._compile_langgraph()

    def _compile_langgraph(self):
        builder = StateGraph(AgentGraphState)

        builder.add_node("pii_guard", self._node_pii_guard)
        builder.add_node("intent_clarifier", self._node_intent_clarifier)
        builder.add_node("clarify_hitl", self._node_clarify_hitl)
        builder.add_node("plan_dag", self._node_plan_dag)
        builder.add_node("stage1_parallel_tools", self._node_stage1_parallel)
        builder.add_node("high_risk_confirm_hitl", self._node_high_risk_confirm_hitl)
        builder.add_node("stage2_dependent_tools", self._node_stage2_dependent)
        builder.add_node("synthesize_llm", self._node_synthesize_llm)
        builder.add_node("reflection_guardrail", self._node_reflection_guardrail)

        builder.add_edge(START, "pii_guard")
        builder.add_edge("pii_guard", "intent_clarifier")
        builder.add_conditional_edges(
            "intent_clarifier",
            self._route_after_intent,
            {
                "clarify": "clarify_hitl",
                "emergency": "plan_dag",
                "analyze": "plan_dag",
            },
        )
        # After resuming from clarify_hitl, loop straight back to intent_clarifier with merged context!
        builder.add_edge("clarify_hitl", "intent_clarifier")
        builder.add_edge("plan_dag", "stage1_parallel_tools")
        builder.add_conditional_edges(
            "stage1_parallel_tools",
            self._route_after_stage1,
            {
                "confirm_high_risk": "high_risk_confirm_hitl",
                "continue": "stage2_dependent_tools",
            },
        )
        builder.add_conditional_edges(
            "high_risk_confirm_hitl",
            self._route_after_high_risk_confirm,
            {
                "proceed": "stage2_dependent_tools",
                "abort": "synthesize_llm",
            },
        )
        builder.add_edge("stage2_dependent_tools", "synthesize_llm")
        builder.add_edge("synthesize_llm", "reflection_guardrail")
        builder.add_edge("reflection_guardrail", END)
        return builder.compile(checkpointer=self.checkpointer)

    def _route_after_intent(self, state: AgentGraphState) -> str:
        intent_d = state.get("intent_dict") or {}
        if intent_d.get("needs_clarification") and not state.get("clarification_resolved"):
            return "clarify"
        if intent_d.get("is_emergency"):
            return "emergency"
        return "analyze"

    def _route_after_stage1(self, state: AgentGraphState) -> str:
        if not state.get("hitl_confirm_high_risk") or state.get("hitl_med_confirmed"):
            return "continue"
        med_out = (state.get("stage_outputs") or {}).get("medication_interaction_checker") or {}
        warnings = med_out.get("warnings") or []
        if len(warnings) > 0:
            return "confirm_high_risk"
        return "continue"

    def _route_after_high_risk_confirm(self, state: AgentGraphState) -> str:
        if state.get("hitl_aborted"):
            return "abort"
        return "proceed"

    def _record_node_span(
        self,
        config: RunnableConfig,
        node_name: str,
        label: str,
        t_node_start: float,
        status: str = "ok",
    ) -> None:
        cfg = config.get("configurable") or {}
        spans = cfg.get("node_spans")
        t_turn = float(cfg.get("t_start", t_node_start))
        if isinstance(spans, list):
            now = time.perf_counter()
            spans.append(
                {
                    "node": node_name,
                    "label": label,
                    "start_ms": round(max(0.0, (t_node_start - t_turn) * 1000.0), 2),
                    "duration_ms": round(max(0.1, (now - t_node_start) * 1000.0), 2),
                    "status": status,
                }
            )

    async def _node_pii_guard(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        cfg = config["configurable"]
        db: Session = cfg["db"]
        patient = db.get(Patient, state["patient_id"])
        known_names = [patient.name] if patient else []
        # Read raw user input from transient request-scoped config (never persisted in checkpoint snapshots!)
        raw_input = str(cfg.pop("raw_message", None) or state.get("raw_message") or "")
        san = pii_sanitizer.sanitize(raw_input, known_names=known_names)
        # Keep reversible PII mapping strictly in transient request-scoped dict (never persisted to checkpoint!)
        cfg["pii_mapping"].update(san.mapping)
        self._record_node_span(config, "pii_guard", "PII 隐私脱敏网关", t0)
        return {
            "raw_message": "",
            "sanitized_text": san.sanitized_text,
            "fail_closed": san.fail_closed_triggered,
            "pii_summary": {
                "masked_count": san.masked_count,
                "entities": san.entities,
                "latency_ms": san.latency_ms,
                "fail_closed_triggered": san.fail_closed_triggered,
                "sanitized_preview": san.sanitized_text[:180],
            },
        }

    async def _node_intent_clarifier(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        cfg = config["configurable"]
        db: Session = cfg["db"]
        sid = state["session_id"]
        patient = db.get(Patient, state["patient_id"])
        known_names = [patient.name] if patient else []
        history = session_memory.get_recent_history(db, sid, known_names=known_names)
        pending = None if state.get("clarification_resolved") else session_memory.get_pending_clarification(db, sid)
        available_tools = tool_registry.list_enabled_descriptors(db)
        intent = await intent_clarifier.analyze_with_llm(
            query=state["sanitized_text"],
            history=history[:-1],
            pending_clarification=pending,
            available_tools=available_tools,
            llm_planner_fn=llm_adapter.plan_intent_and_tools,
            force_offline=bool(state.get("fail_closed")),
        )
        if state.get("clarification_resolved"):
            intent.needs_clarification = False
            session_memory.set_pending_clarification(db, sid, None)
        self._record_node_span(config, "intent_clarifier", "意图解析与红旗安检", t0)
        return {"history": history, "intent_dict": _intent_to_dict(intent)}

    async def _node_clarify_hitl(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        """True LangGraph interrupt() node: suspends thread checkpoint until user clarifies intent."""
        intent_d = state.get("intent_dict") or {}
        interrupt_payload = {
            "interrupt_type": "clarification",
            "prompt": intent_d.get("clarification_prompt")
            or "为了结合您的个人监测数据给出精准分析，请选择或补充您关注的方向：",
            "options": intent_d.get("clarification_options")
            or [
                "结合我近14天的血压与睡眠数据，分析最近头晕的原因",
                "检查我近14天血糖和血压趋势，评估是否达标",
                "核查我在服药物的相互作用、不良反应与饮食禁忌",
                "为我生成一份近30天的结构化健康评估报告",
            ],
            "original_query": state.get("sanitized_text", ""),
        }
        # Suspend execution here; resumed later via Command(resume=user_clarification_text)
        user_reply = interrupt(interrupt_payload)

        cfg = config["configurable"]
        db: Session = cfg["db"]
        patient = db.get(Patient, state["patient_id"])
        known_names = [patient.name] if patient else []
        reply_text = str(user_reply).strip()
        san = pii_sanitizer.sanitize(reply_text, known_names=known_names)
        cfg["pii_mapping"].update(san.mapping)

        merged_query = f"{state.get('sanitized_text', '')}；用户补充说明：{san.sanitized_text}"
        prev_pii = state.get("pii_summary") or {}
        merged_entities = list(dict.fromkeys((prev_pii.get("entities") or []) + san.entities))
        return {
            "raw_message": "",
            "sanitized_text": merged_query,
            "trace_id": cfg.get("trace_id", state["trace_id"]),
            "t_start": cfg.get("t_start", time.perf_counter()),
            "clarification_resolved": True,
            "hitl_resumed_from": "clarification",
            "fail_closed": bool(state.get("fail_closed")) or san.fail_closed_triggered,
            "pii_summary": {
                "masked_count": int(prev_pii.get("masked_count", 0)) + san.masked_count,
                "entities": merged_entities,
                "latency_ms": san.latency_ms,
                "fail_closed_triggered": bool(state.get("fail_closed")) or san.fail_closed_triggered,
                "sanitized_preview": merged_query[:180],
            },
        }

    async def _node_plan_dag(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        db: Session = config["configurable"]["db"]
        intent = _dict_to_intent(state["intent_dict"])
        stages = self.planner.build_plan(db, intent, state["sanitized_text"])
        self._record_node_span(config, "plan_dag", "两阶段 DAG 拓扑规划", t0)
        return {
            "plan_stages_data": [
                {"stage": s.stage, "label": s.label, "parallel": s.parallel, "tasks": s.tasks}
                for s in stages
            ],
            "plan_dag_dicts": [s.to_dict() for s in stages],
            "stage_outputs": {},
            "tool_traces": [],
            "collected_citations": [],
        }

    async def _node_stage1_parallel(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        db: Session = config["configurable"]["db"]
        stages_data = state.get("plan_stages_data") or []
        stage1 = next((s for s in stages_data if s["stage"] == 1), None)
        if not stage1:
            return {"stage1_new_traces": []}

        ctx = ToolContext(
            db=db,
            patient_id=state["patient_id"],
            session_id=state["session_id"],
            sanitized_query=state["sanitized_text"],
            stage_outputs=dict(state.get("stage_outputs") or {}),
        )
        results = await self.sandbox.execute_stage(stage1["tasks"], ctx, parallel=stage1["parallel"])
        outputs = dict(state.get("stage_outputs") or {})
        traces = list(state.get("tool_traces") or [])
        cites = list(state.get("collected_citations") or [])
        new_traces: list[dict[str, Any]] = []

        for res in results:
            outputs[res.tool_name] = res.data
            cites.extend(res.citations)
            td = res.to_trace_dict()
            td["stage"] = 1
            td["parallel_batch"] = stage1["parallel"]
            traces.append(td)
            new_traces.append(td)

        self._record_node_span(config, "stage1_parallel_tools", "阶段 1 并发多源采集", t0)
        return {
            "stage_outputs": outputs,
            "tool_traces": traces,
            "collected_citations": cites,
            "stage1_new_traces": new_traces,
        }

    async def _node_high_risk_confirm_hitl(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        """Second real LangGraph interrupt() node: pauses mid-graph when severe drug interaction is detected."""
        med_out = (state.get("stage_outputs") or {}).get("medication_interaction_checker") or {}
        warnings = med_out.get("warnings") or []
        warn_summary = "\n".join(f"- **[{w['citation']}]** {w['drug']} × {w['trigger']}：{w['warning']}" for w in warnings)
        interrupt_payload = {
            "interrupt_type": "high_risk_med_confirm",
            "prompt": (
                f"### ⚠ 高危用药安全人工确认断点（LangGraph `interrupt()`）\n\n"
                f"阶段 1 用药安全核查已检出潜在风险，图执行已原地暂停并保存 Checkpoint：\n\n{warn_summary}\n\n"
                f"请选择后续处理方式以恢复图执行："
            ),
            "warnings": warnings,
            "options": [
                "我已知晓上述用药风险，继续生成完整循证建议",
                "终止本次用药咨询，仅查看安全就医提醒",
            ],
        }
        decision = interrupt(interrupt_payload)
        decision_str = str(decision).strip()
        aborted = any(k in decision_str for k in ("终止", "取消", "abort", "cancel"))
        cfg = config["configurable"]
        return {
            "trace_id": cfg.get("trace_id", state["trace_id"]),
            "t_start": cfg.get("t_start", time.perf_counter()),
            "hitl_med_confirmed": True,
            "hitl_aborted": aborted,
            "hitl_resumed_from": "high_risk_med_confirm",
        }

    async def _node_stage2_dependent(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        db: Session = config["configurable"]["db"]
        stages_data = state.get("plan_stages_data") or []
        stage2 = next((s for s in stages_data if s["stage"] == 2), None)
        if not stage2:
            return {"stage2_new_traces": []}

        outputs = dict(state.get("stage_outputs") or {})
        traces = list(state.get("tool_traces") or [])
        cites = list(state.get("collected_citations") or [])
        new_traces: list[dict[str, Any]] = []

        for task in stage2["tasks"]:
            ctx = ToolContext(
                db=db,
                patient_id=state["patient_id"],
                session_id=state["session_id"],
                sanitized_query=state["sanitized_text"],
                stage_outputs=outputs,
            )
            res = await self.sandbox.execute_one(task["tool"], task.get("params", {}), ctx)
            outputs[res.tool_name] = res.data
            cites.extend(res.citations)
            td = res.to_trace_dict()
            td["stage"] = 2
            td["parallel_batch"] = False
            traces.append(td)
            new_traces.append(td)

        self._record_node_span(config, "stage2_dependent_tools", "阶段 2 沙箱计算与 MCP", t0)
        return {
            "stage_outputs": outputs,
            "tool_traces": traces,
            "collected_citations": cites,
            "stage2_new_traces": new_traces,
        }

    async def _node_synthesize_llm(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        if state.get("hitl_aborted"):
            med_out = (state.get("stage_outputs") or {}).get("medication_interaction_checker") or {}
            warnings = med_out.get("warnings") or []
            lines = "\n".join(f"- **[{w['citation']}]** {w['warning']}" for w in warnings)
            abort_text = (
                "### 已按您的确认终止高危用药建议生成\n\n"
                "为了您的用药安全，系统已停止进一步推荐操作，请重点遵循以下临床警示：\n\n"
                f"{lines}\n\n"
                "**建议操作**：请携带在服药物清单直接咨询开方医师或临床药师，切勿自行合用或停药。"
            )
            self._record_node_span(config, "synthesize_llm", "HITL 安全终止响应", t0, status="aborted")
            return {
                "draft_content": abort_text,
                "engine_mode": "hitl_safety_abort",
                "fallback_reason": None,
                "ttft_ms": 1,
                "follow_ups": ["查看我近 30 天的健康评估报告", "了解我当前在服药物的常规注意事项"],
                "clarification_options": [],
            }

        try:
            writer = get_stream_writer()
        except Exception:
            writer = None

        intent = _dict_to_intent(state["intent_dict"])
        llm_resp = None
        async for item in llm_adapter.synthesize_stream(
            sanitized_query=state["sanitized_text"],
            intent=intent,
            evidence=state.get("stage_outputs") or {},
            history=(state.get("history") or [])[:-1],
            force_offline=bool(state.get("fail_closed")),
        ):
            if item["type"] == "delta" and writer is not None:
                writer({"event": "token_delta", "data": {"delta": item["delta"]}})
            elif item["type"] == "done":
                llm_resp = item["response"]

        assert llm_resp is not None
        self._record_node_span(config, "synthesize_llm", "大模型循证生成", t0)
        return {
            "draft_content": llm_resp.content,
            "engine_mode": llm_resp.engine_mode,
            "fallback_reason": llm_resp.fallback_reason,
            "ttft_ms": llm_resp.ttft_ms,
            "follow_ups": llm_resp.follow_ups,
            "clarification_options": [],
        }

    async def _node_reflection_guardrail(self, state: AgentGraphState, config: RunnableConfig) -> dict[str, Any]:
        t0 = time.perf_counter()
        cfg = config["configurable"]
        db: Session = cfg["db"]
        user: User = cfg["user"]
        sid = state["session_id"]

        refined, refl_meta = self.guardrail.inspect_and_refine(
            draft=state["draft_content"],
            citations=state.get("collected_citations") or [],
            engine_mode=state["engine_mode"],
            fallback_reason=state.get("fallback_reason"),
        )
        if state.get("ttft_ms") is not None:
            refl_meta["ttft_ms"] = state["ttft_ms"]
        refl_meta["planner_mode"] = (state.get("intent_dict") or {}).get("planner_mode", "rule_based")
        if state.get("hitl_resumed_from"):
            refl_meta["hitl_resumed_from"] = state["hitl_resumed_from"]
            telemetry.record_hitl_event(
                "abort" if state.get("hitl_aborted") else "resume",
                str(state["hitl_resumed_from"]),
            )

        mapping = cfg.get("pii_mapping") or {}
        final_text = pii_sanitizer.restore_safe_salutation(refined, mapping)
        mapping.clear()

        self._record_node_span(config, "reflection_guardrail", "反思校验与医疗护栏", t0)
        refl_meta["node_spans"] = list(cfg.get("node_spans") or [])

        total_ms = max(1, int((time.perf_counter() - state["t_start"]) * 1000))
        telemetry.record_agent_turn(
            engine_mode=state["engine_mode"],
            intent_type=(state.get("intent_dict") or {}).get("intent_type", "unknown"),
            pii_entities=(state.get("pii_summary") or {}).get("entities") or [],
            tool_traces=state.get("tool_traces") or [],
            guardrail_rewrites=int(refl_meta.get("guardrail_rewrites") or 0),
        )
        trace_row = ExecutionTrace(
            trace_id=state["trace_id"],
            session_id=sid,
            patient_id=state["patient_id"],
            user_id=user.id,
            engine_mode=state["engine_mode"],
            sanitized_query=state["sanitized_text"],
            pii_summary=state["pii_summary"],
            intent_info=state["intent_dict"],
            plan_dag=state.get("plan_dag_dicts") or [],
            tool_calls=state.get("tool_traces") or [],
            reflection=refl_meta,
            total_latency_ms=total_ms,
        )
        db.add(trace_row)
        db.flush()
        db.add(
            ChatMessage(
                session_id=sid,
                role="assistant",
                content=final_text,
                trace_id=state["trace_id"],
                follow_ups=state.get("follow_ups") or [],
            )
        )
        sess = db.get(ChatSession, sid)
        if sess:
            sess.updated_at = utcnow()
        db.commit()
        session_memory.append_turn_cache(sid, "assistant", final_text)

        return {
            "final_text": final_text,
            "reflection_meta": refl_meta,
            "total_latency_ms": total_ms,
            "engine_mode": state["engine_mode"],
            "follow_ups": state.get("follow_ups") or [],
            "clarification_options": [],
        }

    async def get_thread_checkpoint_status(self, db: Session, session_id: str) -> dict[str, Any]:
        """Inspect current LangGraph checkpoint snapshot & pending HITL interrupts for a session thread."""
        cfg: RunnableConfig = {"configurable": {"thread_id": session_id, "db": db}}
        snap = await self.graph.aget_state(cfg)
        pending_interrupts: list[dict[str, Any]] = []
        for task in getattr(snap, "tasks", ()) or ():
            for intr in getattr(task, "interrupts", ()) or ():
                val = getattr(intr, "value", intr)
                pending_interrupts.append(val if isinstance(val, dict) else {"value": val})
        return {
            "thread_id": session_id,
            "is_interrupted": bool(pending_interrupts),
            "next_nodes": list(getattr(snap, "next", ()) or ()),
            "interrupts": pending_interrupts,
            "checkpoint_id": (snap.config.get("configurable") or {}).get("checkpoint_id") if snap and snap.config else None,
        }

    async def run_turn_stream(
        self,
        db: Session,
        user: User,
        patient_id: str,
        message: str,
        session_id: str | None = None,
        hitl_confirm_high_risk: bool = False,
        explicit_resume: bool = False,
    ) -> AsyncGenerator[dict[str, Any], None]:
        t_start = time.perf_counter()
        trace_id = f"trc_{uuid.uuid4().hex[:12]}"

        pat = db.get(Patient, patient_id)
        known_names = [pat.name] if pat else []
        pre_san = pii_sanitizer.sanitize(message, known_names=known_names)

        sess = db.get(ChatSession, session_id) if session_id else None
        if sess is None:
            session_id = session_id or f"sess_{patient_id}_{uuid.uuid4().hex[:8]}"
            sess = ChatSession(
                id=session_id,
                patient_id=patient_id,
                user_id=user.id,
                title=_build_clean_session_title(pre_san.sanitized_text),
            )
            db.add(sess)
            db.commit()

        # ChatMessage.content is transparently encrypted at rest via EncryptedText (AES-256-GCM),
        # while Redis short-term cache stores strictly PII-sanitized text only.
        db.add(ChatMessage(session_id=session_id, role="user", content=message))
        db.commit()
        session_memory.append_turn_cache(session_id, "user", pre_san.sanitized_text)

        # Build RunnableConfig carrying thread_id (Checkpointer key) & non-serializable runtime handles.
        # Raw user message & reversible PII mapping stay strictly in transient request-scoped config.
        transient_pii_map: dict[str, str] = dict(pre_san.mapping)
        node_spans: list[dict[str, Any]] = []
        run_config: RunnableConfig = {
            "configurable": {
                "thread_id": session_id,
                "db": db,
                "user": user,
                "raw_message": message,
                "pii_mapping": transient_pii_map,
                "node_spans": node_spans,
                "trace_id": trace_id,
                "t_start": t_start,
            }
        }

        # Check whether this thread is currently suspended at a LangGraph interrupt() checkpoint
        thread_status = await self.get_thread_checkpoint_status(db, session_id)
        is_resuming = bool(thread_status["is_interrupted"])

        if explicit_resume and not is_resuming:
            raise ValueError(f"会话 {session_id} 当前不存在挂起的 LangGraph interrupt() 断点")

        if is_resuming:
            # Pass strictly PII-sanitized resume value so even checkpoint pending-writes contain zero raw PII
            graph_input: Any = Command(resume=pre_san.sanitized_text)
            yield {
                "event": "stage_update",
                "data": {
                    "stage": "hitl_resume",
                    "label": "LangGraph[HITL] 从持久化 Checkpoint 断点原地恢复图执行",
                    "session_id": session_id,
                    "trace_id": trace_id,
                },
            }
        else:
            graph_input = {
                "patient_id": patient_id,
                "session_id": session_id,
                "trace_id": trace_id,
                "raw_message": "",
                "t_start": t_start,
                "hitl_confirm_high_risk": hitl_confirm_high_risk,
                "clarification_resolved": False,
                "hitl_med_confirmed": False,
                "hitl_aborted": False,
                "hitl_resumed_from": None,
                "plan_stages_data": [],
                "plan_dag_dicts": [],
                "stage_outputs": {},
                "tool_traces": [],
                "stage1_new_traces": [],
                "stage2_new_traces": [],
                "collected_citations": [],
                "draft_content": "",
                "fallback_reason": None,
                "ttft_ms": None,
                "follow_ups": [],
                "clarification_options": [],
            }
            yield {
                "event": "stage_update",
                "data": {
                    "stage": "pii_guard",
                    "label": "LangGraph[S1] 感知输入与本地 PII 隐私脱敏",
                    "session_id": session_id,
                    "trace_id": trace_id,
                },
            }

        final_outputs: dict[str, Any] = {}
        stage_outputs_snapshot: dict[str, Any] = {}
        interrupt_payload: dict[str, Any] | None = None
        last_pii_summary: dict[str, Any] = {}
        last_intent_dict: dict[str, Any] = {}
        last_plan_dag: list[dict[str, Any]] = []
        last_tool_traces: list[dict[str, Any]] = []

        async for mode, chunk in self.graph.astream(graph_input, config=run_config, stream_mode=["updates", "custom"]):
            if mode == "custom":
                if isinstance(chunk, dict) and "event" in chunk:
                    yield chunk
                continue

            if not isinstance(chunk, dict):
                continue

            # Detect genuine LangGraph interrupt() suspension!
            if "__interrupt__" in chunk:
                intr_list = chunk["__interrupt__"]
                if intr_list:
                    first = intr_list[0]
                    val = getattr(first, "value", first)
                    interrupt_payload = val if isinstance(val, dict) else {"prompt": str(val), "options": []}
                continue

            for node_name, delta in chunk.items():
                if not isinstance(delta, dict):
                    continue
                if "stage_outputs" in delta:
                    stage_outputs_snapshot = delta["stage_outputs"]
                if "pii_summary" in delta:
                    last_pii_summary = delta["pii_summary"]
                if "intent_dict" in delta:
                    last_intent_dict = delta["intent_dict"]
                if "plan_dag_dicts" in delta:
                    last_plan_dag = delta["plan_dag_dicts"]
                if "tool_traces" in delta:
                    last_tool_traces = delta["tool_traces"]

                if node_name == "pii_guard":
                    yield {"event": "pii_audit", "data": delta["pii_summary"]}
                    yield {"event": "stage_update", "data": {"stage": "intent", "label": "LangGraph[S2] 意图理解、急症红旗与动态工具规划"}}

                elif node_name == "clarify_hitl":
                    yield {"event": "pii_audit", "data": delta["pii_summary"]}
                    yield {"event": "stage_update", "data": {"stage": "intent", "label": "LangGraph[HITL已恢复] 融合补充说明重新规划"}}

                elif node_name == "intent_clarifier":
                    yield {"event": "intent_parsed", "data": delta["intent_dict"]}

                elif node_name == "plan_dag":
                    yield {"event": "plan_created", "data": {"stages": delta["plan_dag_dicts"]}}
                    yield {"event": "stage_update", "data": {"stage": "stage1", "label": "LangGraph[S4] 阶段 1 无依赖微内核/ChromaDB 并发调度"}}

                elif node_name == "stage1_parallel_tools":
                    for td in delta.get("stage1_new_traces") or []:
                        yield {"event": "tool_result", "data": td}
                    yield {"event": "stage_update", "data": {"stage": "stage2", "label": "LangGraph[S4] 阶段 2 沙箱统计、MCP 专科风险与报告合成"}}

                elif node_name == "high_risk_confirm_hitl":
                    yield {"event": "stage_update", "data": {"stage": "hitl_resumed", "label": "LangGraph[HITL已确认] 继续执行后续节点"}}

                elif node_name == "stage2_dependent_tools":
                    for td in delta.get("stage2_new_traces") or []:
                        yield {"event": "tool_result", "data": td}
                    yield {"event": "stage_update", "data": {"stage": "synthesis", "label": "LangGraph[S5] 大模型流式循证生成与反思安全护栏校验"}}

                elif node_name == "reflection_guardrail":
                    yield {"event": "reflection", "data": delta["reflection_meta"]}
                    final_outputs = delta

        # Handle suspended HITL interrupt (clarification or high-risk medication confirm)
        if interrupt_payload is not None:
            intr_type = str(interrupt_payload.get("interrupt_type", "clarification"))
            prompt_text = str(interrupt_payload.get("prompt", ""))
            options = list(interrupt_payload.get("options") or [])
            total_ms = max(1, int((time.perf_counter() - t_start) * 1000))
            engine_tag = "clarifier_direct" if intr_type == "clarification" else "hitl_interrupt_paused"
            node_spans.append(
                {
                    "node": "hitl_interrupt",
                    "label": f"LangGraph interrupt() 断点挂起 ({intr_type})",
                    "start_ms": round(max(0.0, (time.perf_counter() - t_start) * 1000.0 - 0.5), 2),
                    "duration_ms": 0.5,
                    "status": "interrupted",
                }
            )
            telemetry.record_hitl_event("interrupt", intr_type)
            telemetry.record_agent_turn(
                engine_mode=engine_tag,
                intent_type=last_intent_dict.get("intent_type", intr_type),
                pii_entities=last_pii_summary.get("entities") or [],
                tool_traces=last_tool_traces,
            )
            refl = {
                "passed": True,
                "guardrail_rewrites": 0,
                "citations": [],
                "citation_count": 0,
                "disclaimer_appended": False,
                "engine_mode": engine_tag,
                "hitl_interrupted": True,
                "interrupt_type": intr_type,
                "node_spans": list(node_spans),
            }
            trace_row = ExecutionTrace(
                trace_id=trace_id,
                session_id=session_id,
                patient_id=patient_id,
                user_id=user.id,
                engine_mode=engine_tag,
                sanitized_query=last_pii_summary.get("sanitized_preview") or message,
                pii_summary=last_pii_summary,
                intent_info=last_intent_dict,
                plan_dag=last_plan_dag,
                tool_calls=last_tool_traces,
                reflection=refl,
                total_latency_ms=total_ms,
            )
            db.add(trace_row)
            db.flush()
            db.add(
                ChatMessage(
                    session_id=session_id,
                    role="assistant",
                    content=prompt_text,
                    trace_id=trace_id,
                    clarification_options=options,
                )
            )
            db.commit()
            self.checkpointer.persist_thread(session_id, db=db, is_interrupted=True)
            session_memory.append_turn_cache(session_id, "assistant", prompt_text)

            yield {
                "event": "hitl_interrupt",
                "data": {
                    "session_id": session_id,
                    "trace_id": trace_id,
                    "interrupt_type": intr_type,
                    "prompt": prompt_text,
                    "options": options,
                },
            }
            yield {"event": "reflection", "data": refl}
            yield {
                "event": "final_answer",
                "data": {
                    "session_id": session_id,
                    "trace_id": trace_id,
                    "content": prompt_text,
                    "follow_ups": [],
                    "clarification_options": options,
                    "citations": [],
                    "engine_mode": engine_tag,
                    "interrupted": True,
                    "interrupt_type": intr_type,
                    "total_latency_ms": total_ms,
                    "report_id": None,
                },
            }
            return

        self.checkpointer.persist_thread(session_id, db=db, is_interrupted=False)

        yield {
            "event": "final_answer",
            "data": {
                "session_id": session_id,
                "trace_id": trace_id,
                "content": final_outputs.get("final_text", ""),
                "follow_ups": final_outputs.get("follow_ups", []),
                "clarification_options": final_outputs.get("clarification_options", []),
                "citations": (final_outputs.get("reflection_meta") or {}).get("citations", []),
                "engine_mode": final_outputs.get("engine_mode", "offline_deterministic"),
                "interrupted": False,
                "interrupt_type": None,
                "total_latency_ms": final_outputs.get("total_latency_ms", 0),
                "report_id": (stage_outputs_snapshot.get("health_report_generator") or {}).get("report_id"),
            },
        }


orchestrator_core = OrchestratorCore()

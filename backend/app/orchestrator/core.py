"""LangGraph StateGraph Cognitive Orchestrator & Reflection Safety Guardrail (C09 / Perceptual Cycle / SSE / Trace)."""
from __future__ import annotations

import re
import time
import uuid
from typing import Any, AsyncGenerator, TypedDict

from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph
from sqlalchemy.orm import Session

from app.gateway.pii_sanitizer import pii_sanitizer
from app.memory.session_memory import session_memory
from app.models.entities import ChatMessage, ChatSession, ExecutionTrace, Patient, User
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
    """Explicit LangGraph StateGraph schema representing the Perceptual Cycle (GB/Z 242)."""
    # Runtime context references
    db: Any
    user: Any
    patient_id: str
    session_id: str
    trace_id: str
    raw_message: str
    t_start: float

    # Stage 1: PII Guard
    sanitized_text: str
    pii_mapping: dict[str, str]
    pii_summary: dict[str, Any]
    fail_closed: bool

    # Stage 2: Intent & Clarification
    history: list[dict]
    intent_obj: IntentAnalysis
    intent_dict: dict[str, Any]

    # Stage 3: DAG Plan
    plan_stages: list[PlanStage]
    plan_dag_dicts: list[dict[str, Any]]

    # Stage 4: Microkernel & MCP Tool Execution
    stage_outputs: dict[str, Any]
    tool_traces: list[dict[str, Any]]
    collected_citations: list[str]
    stage1_new_traces: list[dict[str, Any]]
    stage2_new_traces: list[dict[str, Any]]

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
    """Compiles and streams a real LangGraph StateGraph aligning 1:1 with SAD Fig 3-7 State Machine."""

    def __init__(self):
        self.planner = TaskDAGPlanner(tool_registry)
        self.sandbox = ExecutionSandbox(tool_registry, max_retries=2)
        self.guardrail = ReflectionGuardrail()
        self.graph = self._compile_langgraph()

    def _compile_langgraph(self):
        builder = StateGraph(AgentGraphState)

        builder.add_node("pii_guard", self._node_pii_guard)
        builder.add_node("intent_clarifier", self._node_intent_clarifier)
        builder.add_node("clarify_response", self._node_clarify_response)
        builder.add_node("plan_dag", self._node_plan_dag)
        builder.add_node("stage1_parallel_tools", self._node_stage1_parallel)
        builder.add_node("stage2_dependent_tools", self._node_stage2_dependent)
        builder.add_node("synthesize_llm", self._node_synthesize_llm)
        builder.add_node("reflection_guardrail", self._node_reflection_guardrail)

        builder.add_edge(START, "pii_guard")
        builder.add_edge("pii_guard", "intent_clarifier")
        builder.add_conditional_edges(
            "intent_clarifier",
            self._route_after_intent,
            {
                "clarify": "clarify_response",
                "emergency": "plan_dag",
                "analyze": "plan_dag",
            },
        )
        builder.add_edge("clarify_response", END)
        builder.add_edge("plan_dag", "stage1_parallel_tools")
        builder.add_edge("stage1_parallel_tools", "stage2_dependent_tools")
        builder.add_edge("stage2_dependent_tools", "synthesize_llm")
        builder.add_edge("synthesize_llm", "reflection_guardrail")
        builder.add_edge("reflection_guardrail", END)
        return builder.compile()

    def _route_after_intent(self, state: AgentGraphState) -> str:
        intent = state["intent_obj"]
        if intent.needs_clarification:
            return "clarify"
        if intent.is_emergency:
            return "emergency"
        return "analyze"

    async def _node_pii_guard(self, state: AgentGraphState) -> dict[str, Any]:
        db: Session = state["db"]
        patient = db.get(Patient, state["patient_id"])
        known_names = [patient.name] if patient else []
        san = pii_sanitizer.sanitize(state["raw_message"], known_names=known_names)
        return {
            "sanitized_text": san.sanitized_text,
            "pii_mapping": san.mapping,
            "fail_closed": san.fail_closed_triggered,
            "pii_summary": {
                "masked_count": san.masked_count,
                "entities": san.entities,
                "latency_ms": san.latency_ms,
                "fail_closed_triggered": san.fail_closed_triggered,
                "sanitized_preview": san.sanitized_text[:180],
            },
        }

    async def _node_intent_clarifier(self, state: AgentGraphState) -> dict[str, Any]:
        db: Session = state["db"]
        sid = state["session_id"]
        history = session_memory.get_recent_history(db, sid)
        pending = session_memory.get_pending_clarification(db, sid)
        available_tools = tool_registry.list_enabled_descriptors(db)
        intent = await intent_clarifier.analyze_with_llm(
            query=state["sanitized_text"],
            history=history[:-1],
            pending_clarification=pending,
            available_tools=available_tools,
            llm_planner_fn=llm_adapter.plan_intent_and_tools,
            force_offline=bool(state.get("fail_closed")),
        )
        if not intent.needs_clarification and pending:
            session_memory.set_pending_clarification(db, sid, None)
        intent_dict = {
            "intent_type": intent.intent_type,
            "confidence": intent.confidence,
            "is_emergency": intent.is_emergency,
            "needs_clarification": intent.needs_clarification,
            "days_window": intent.days_window,
            "focus_categories": intent.focus_categories,
            "skill_groups": intent.skill_groups,
            "selected_tools": intent.selected_tools,
            "planner_mode": intent.planner_mode,
            "reasoning": intent.reasoning,
            "orchestration_engine": "LangGraph StateGraph",
        }
        return {"history": history, "intent_obj": intent, "intent_dict": intent_dict}

    async def _node_clarify_response(self, state: AgentGraphState) -> dict[str, Any]:
        db: Session = state["db"]
        intent = state["intent_obj"]
        sid = state["session_id"]
        session_memory.set_pending_clarification(db, sid, {"original_query": state["sanitized_text"]})
        total_ms = max(1, int((time.perf_counter() - state["t_start"]) * 1000))
        refl = {
            "passed": True,
            "guardrail_rewrites": 0,
            "citations": [],
            "citation_count": 0,
            "disclaimer_appended": False,
            "engine_mode": "clarifier_direct",
        }
        trace_row = ExecutionTrace(
            trace_id=state["trace_id"],
            session_id=sid,
            patient_id=state["patient_id"],
            user_id=state["user"].id,
            engine_mode="clarifier_direct",
            sanitized_query=state["sanitized_text"],
            pii_summary=state["pii_summary"],
            intent_info=state["intent_dict"],
            plan_dag=[],
            tool_calls=[],
            reflection=refl,
            total_latency_ms=total_ms,
        )
        db.add(trace_row)
        db.flush()
        db.add(
            ChatMessage(
                session_id=sid,
                role="assistant",
                content=intent.clarification_prompt,
                trace_id=state["trace_id"],
                clarification_options=intent.clarification_options,
            )
        )
        db.commit()
        session_memory.append_turn_cache(sid, "assistant", intent.clarification_prompt)
        return {
            "final_text": intent.clarification_prompt,
            "clarification_options": intent.clarification_options,
            "follow_ups": [],
            "engine_mode": "clarifier_direct",
            "reflection_meta": refl,
            "total_latency_ms": total_ms,
        }

    async def _node_plan_dag(self, state: AgentGraphState) -> dict[str, Any]:
        stages = self.planner.build_plan(state["db"], state["intent_obj"], state["sanitized_text"])
        return {
            "plan_stages": stages,
            "plan_dag_dicts": [s.to_dict() for s in stages],
            "stage_outputs": {},
            "tool_traces": [],
            "collected_citations": [],
        }

    async def _node_stage1_parallel(self, state: AgentGraphState) -> dict[str, Any]:
        stages = state.get("plan_stages") or []
        stage1 = next((s for s in stages if s.stage == 1), None)
        if not stage1:
            return {"stage1_new_traces": []}

        ctx = ToolContext(
            db=state["db"],
            patient_id=state["patient_id"],
            session_id=state["session_id"],
            sanitized_query=state["sanitized_text"],
            stage_outputs=dict(state.get("stage_outputs") or {}),
        )
        results = await self.sandbox.execute_stage(stage1.tasks, ctx, parallel=stage1.parallel)
        outputs = dict(state.get("stage_outputs") or {})
        traces = list(state.get("tool_traces") or [])
        cites = list(state.get("collected_citations") or [])
        new_traces: list[dict[str, Any]] = []

        for res in results:
            outputs[res.tool_name] = res.data
            cites.extend(res.citations)
            td = res.to_trace_dict()
            td["stage"] = 1
            td["parallel_batch"] = stage1.parallel
            traces.append(td)
            new_traces.append(td)

        return {
            "stage_outputs": outputs,
            "tool_traces": traces,
            "collected_citations": cites,
            "stage1_new_traces": new_traces,
        }

    async def _node_stage2_dependent(self, state: AgentGraphState) -> dict[str, Any]:
        stages = state.get("plan_stages") or []
        stage2 = next((s for s in stages if s.stage == 2), None)
        if not stage2:
            return {"stage2_new_traces": []}

        outputs = dict(state.get("stage_outputs") or {})
        traces = list(state.get("tool_traces") or [])
        cites = list(state.get("collected_citations") or [])
        new_traces: list[dict[str, Any]] = []

        for task in stage2.tasks:
            ctx = ToolContext(
                db=state["db"],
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

        return {
            "stage_outputs": outputs,
            "tool_traces": traces,
            "collected_citations": cites,
            "stage2_new_traces": new_traces,
        }

    async def _node_synthesize_llm(self, state: AgentGraphState) -> dict[str, Any]:
        try:
            writer = get_stream_writer()
        except Exception:
            writer = None

        llm_resp = None
        async for item in llm_adapter.synthesize_stream(
            sanitized_query=state["sanitized_text"],
            intent=state["intent_obj"],
            evidence=state.get("stage_outputs") or {},
            history=(state.get("history") or [])[:-1],
            force_offline=bool(state.get("fail_closed")),
        ):
            if item["type"] == "delta" and writer is not None:
                writer({"event": "token_delta", "data": {"delta": item["delta"]}})
            elif item["type"] == "done":
                llm_resp = item["response"]

        assert llm_resp is not None
        return {
            "draft_content": llm_resp.content,
            "engine_mode": llm_resp.engine_mode,
            "fallback_reason": llm_resp.fallback_reason,
            "ttft_ms": llm_resp.ttft_ms,
            "follow_ups": llm_resp.follow_ups,
            "clarification_options": [],
        }

    async def _node_reflection_guardrail(self, state: AgentGraphState) -> dict[str, Any]:
        db: Session = state["db"]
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
        mapping = state.get("pii_mapping") or {}
        final_text = pii_sanitizer.restore_safe_salutation(refined, mapping)
        mapping.clear()

        total_ms = max(1, int((time.perf_counter() - state["t_start"]) * 1000))
        trace_row = ExecutionTrace(
            trace_id=state["trace_id"],
            session_id=sid,
            patient_id=state["patient_id"],
            user_id=state["user"].id,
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

    async def run_turn_stream(
        self,
        db: Session,
        user: User,
        patient_id: str,
        message: str,
        session_id: str | None = None,
    ) -> AsyncGenerator[dict[str, Any], None]:
        t_start = time.perf_counter()
        trace_id = f"trc_{uuid.uuid4().hex[:12]}"

        sess = db.get(ChatSession, session_id) if session_id else None
        if sess is None:
            session_id = session_id or f"sess_{patient_id}_{uuid.uuid4().hex[:8]}"
            sess = ChatSession(
                id=session_id,
                patient_id=patient_id,
                user_id=user.id,
                title=message[:28] + ("..." if len(message) > 28 else ""),
            )
            db.add(sess)
            db.commit()

        db.add(ChatMessage(session_id=session_id, role="user", content=message))
        db.commit()
        session_memory.append_turn_cache(session_id, "user", message)

        yield {
            "event": "stage_update",
            "data": {"stage": "pii_guard", "label": "LangGraph[S1] 感知输入与本地 PII 隐私脱敏", "session_id": session_id, "trace_id": trace_id},
        }

        init_state: AgentGraphState = {
            "db": db,
            "user": user,
            "patient_id": patient_id,
            "session_id": session_id,
            "trace_id": trace_id,
            "raw_message": message,
            "t_start": t_start,
        }

        final_outputs: dict[str, Any] = {}
        stage_outputs_snapshot: dict[str, Any] = {}

        async for mode, chunk in self.graph.astream(init_state, stream_mode=["updates", "custom"]):
            if mode == "custom":
                if isinstance(chunk, dict) and "event" in chunk:
                    yield chunk
                continue

            for node_name, delta in chunk.items():
                if not isinstance(delta, dict):
                    continue
                if "stage_outputs" in delta:
                    stage_outputs_snapshot = delta["stage_outputs"]

                if node_name == "pii_guard":
                    yield {"event": "pii_audit", "data": delta["pii_summary"]}
                    yield {"event": "stage_update", "data": {"stage": "intent", "label": "LangGraph[S2] 意图理解、急症红旗与动态工具规划"}}

                elif node_name == "intent_clarifier":
                    yield {"event": "intent_parsed", "data": delta["intent_dict"]}

                elif node_name == "clarify_response":
                    final_outputs = delta

                elif node_name == "plan_dag":
                    yield {"event": "plan_created", "data": {"stages": delta["plan_dag_dicts"]}}
                    yield {"event": "stage_update", "data": {"stage": "stage1", "label": "LangGraph[S4] 阶段 1 无依赖微内核/ChromaDB 并发调度"}}

                elif node_name == "stage1_parallel_tools":
                    for td in delta.get("stage1_new_traces") or []:
                        yield {"event": "tool_result", "data": td}
                    yield {"event": "stage_update", "data": {"stage": "stage2", "label": "LangGraph[S4] 阶段 2 沙箱统计、MCP 专科风险与报告合成"}}

                elif node_name == "stage2_dependent_tools":
                    for td in delta.get("stage2_new_traces") or []:
                        yield {"event": "tool_result", "data": td}
                    yield {"event": "stage_update", "data": {"stage": "synthesis", "label": "LangGraph[S5] 大模型流式循证生成与反思安全护栏校验"}}

                elif node_name == "reflection_guardrail":
                    yield {"event": "reflection", "data": delta["reflection_meta"]}
                    final_outputs = delta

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
                "total_latency_ms": final_outputs.get("total_latency_ms", 0),
                "report_id": (stage_outputs_snapshot.get("health_report_generator") or {}).get("report_id"),
            },
        }


orchestrator_core = OrchestratorCore()

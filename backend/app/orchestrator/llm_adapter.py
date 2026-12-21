"""Unified LLM Adapter Strategy Interface: OpenAI SDK AsyncOpenAI (8s circuit breaker) + Offline Clinical Engine (C10 / ADD_D6)."""
from __future__ import annotations

import json
import re
import time
from abc import ABC, abstractmethod
from dataclasses import dataclass
from typing import Any, AsyncGenerator

import httpx
from openai import AsyncOpenAI
from pydantic import BaseModel, Field

from app.config import settings
from app.orchestrator.intent_clarifier import IntentAnalysis

_THINK_BLOCK_RE = re.compile(r"<think>.*?</think>\s*", re.DOTALL | re.IGNORECASE)


def _strip_think_tags(text: str) -> str:
    """Safely remove any residual <think>...</think> reasoning block emitted by Qwen3/DeepSeek-R1 models."""
    cleaned = _THINK_BLOCK_RE.sub("", text)
    if "<think>" in cleaned:
        cleaned = cleaned.split("<think>", 1)[0]
    return cleaned.strip()


class LLMPlanSchema(BaseModel):
    """Pydantic schema enforcing Structured Output from LLM Planner (qwen2.5:7b / OpenAI-compatible)."""

    intent_type: str = Field(
        default="vitals_analysis",
        description="One of: clarification_needed, report_generation, medication_safety, vitals_analysis, lifestyle_qa",
    )
    confidence: float = Field(default=0.9, ge=0.0, le=1.0)
    needs_clarification: bool = Field(default=False)
    clarification_prompt: str = Field(default="")
    clarification_options: list[str] = Field(default_factory=list)
    days_window: int = Field(default=14, ge=3, le=90)
    focus_categories: list[str] = Field(default_factory=lambda: ["综合"])
    selected_tools: list[str] = Field(default_factory=list)
    reasoning: str = Field(default="")


@dataclass
class LLMResponse:
    content: str
    engine_mode: str  # llm_ollama_qwen2.5 | llm_openai_compatible | offline_deterministic | offline_fallback_timeout
    follow_ups: list[str]
    fallback_reason: str | None = None
    ttft_ms: int | None = None
    model_name: str | None = None


class BaseLLMProvider(ABC):
    @abstractmethod
    async def synthesize(
        self,
        sanitized_query: str,
        intent: IntentAnalysis,
        evidence: dict[str, Any],
        history: list[dict],
    ) -> LLMResponse:
        raise NotImplementedError


class OfflineDeterministicClinicalProvider(BaseLLMProvider):
    """Zero-dependency, deterministic clinical evidence synthesizer ensuring 100% offline runnability & testability."""

    async def synthesize(
        self,
        sanitized_query: str,
        intent: IntentAnalysis,
        evidence: dict[str, Any],
        history: list[dict],
    ) -> LLMResponse:
        ehr = evidence.get("ehr_vitals_query", {})
        trend = evidence.get("vitals_trend_analyzer", {})
        rag = evidence.get("clinical_guideline_rag", {})
        med = evidence.get("medication_interaction_checker", {})
        rpt = evidence.get("health_report_generator", {})
        mcp_cvd = evidence.get("bmi_cvd_risk_calculator", {})

        if rpt and rpt.get("markdown_content"):
            return LLMResponse(
                content=rpt["markdown_content"],
                engine_mode="offline_deterministic",
                follow_ups=rpt.get("follow_ups", []),
            )

        profile = ehr.get("profile", {})
        hits = rag.get("hits", [])
        med_warnings = med.get("warnings", [])
        side_matches = med.get("side_effect_matches", [])
        anomalies = trend.get("anomalies", [])

        sections: list[str] = []

        if intent.is_emergency:
            triggers = "、".join(intent.emergency_triggers)
            sections.append(
                f"### ⚠ 急危重症安全警示（检测到高危症状：{triggers}）\n\n"
                "您描述的症状属于**潜在心脑血管或呼吸急症红旗表现**，LangGraph 协调器已立即熔断常规分析。\n\n"
                "**请立刻采取以下措施**：\n"
                "1. **立即停止一切体力活动**，保持静坐或半卧位休息；\n"
                "2. **第一时间拨打 120 急救电话**或请家属陪同前往最近医院急诊科/胸痛卒中中心，切勿自行驾车；\n"
                "3. 若伴随血压骤升，请勿擅自加倍吞服降压药物。"
            )
            if hits:
                sections.append(
                    "### 临床急救规范依据（ChromaDB 循证检索）\n"
                    + "\n".join(f"- **[{h['code']}] {h['title']}**：{h['content']}" for h in hits)
                )
            return LLMResponse(
                content="\n\n".join(sections),
                engine_mode="offline_deterministic",
                follow_ups=["如何进行“中风120”快速自查？", "急诊就医前家属应提前准备哪些用药清单信息？"],
            )

        conds = "、".join(profile.get("conditions", [])) or "日常健康监测"
        sections.append(
            f"### 1. 个性化健康档案与数据分析摘要\n"
            f"结合您（{profile.get('patient_alias', '监测用户')}，档案基础情况：**{conds}**）的本地体征监测与 ChromaDB 循证指南库，分析如下："
        )

        if trend and trend.get("has_data"):
            m = trend["metrics"]
            risk_cn = {"HIGH": "中高风险", "MEDIUM": "中度关注", "LOW": "总体平稳"}.get(trend["risk_level"], "关注")
            bullets = [
                f"- **监测周期与评级**：近 **{trend['sample_days']} 天**，综合健康评分 **{trend['health_score']}/100**（风险等级：**{risk_cn}**）；",
                f"- **血压趋势**：均值 **{m['systolic_bp']['mean']}/{m['diastolic_bp']['mean']} mmHg**（波动 {m['systolic_bp']['min']}~{m['systolic_bp']['max']} mmHg，达标率 **{trend['bp_in_target_rate']}%**）；",
                f"- **血糖与心率**：空腹血糖均值 **{m['fasting_glucose']['mean']} mmol/L**（达标率 **{trend['glu_in_target_rate']}%**），静息心率均值 **{m['heart_rate']['mean']} bpm**；",
                f"- **睡眠监测**：平均夜间睡眠 **{m['sleep_hours']['mean']} 小时**；{trend.get('correlation_note', '')}",
            ]
            if anomalies:
                bullets.append("- **检出异常要点**：" + "；".join(anomalies) + "。")
            sections.append("\n".join(bullets))

        if mcp_cvd and mcp_cvd.get("summary"):
            sections.append(
                f"### 2. 专科风险评估（MCP 协议外部工具调用结果）\n- {mcp_cvd['summary']}"
            )
        mcp_egfr = evidence.get("egfr_ckd_calculator") or {}
        if mcp_egfr and mcp_egfr.get("summary"):
            sections.append(
                f"### 肾功能 CKD-EPI 评估（独立进程 FastMCP 工具）\n- {mcp_egfr['summary']}"
            )
        mcp_dash = evidence.get("dash_sodium_budget_planner") or {}
        if mcp_dash and mcp_dash.get("summary"):
            tips = "\n".join(f"  - {t}" for t in (mcp_dash.get("meal_plan_tips") or []))
            sections.append(
                f"### 高血压 DASH 限盐膳食预算（独立进程 FastMCP 工具）\n- {mcp_dash['summary']}\n{tips}"
            )

        if med_warnings or side_matches:
            med_sec = ["### 用药安全与相互作用核查结果"]
            for w in med_warnings:
                med_sec.append(f"- **⚠ 风险提示 [{w['citation']}]**（{w['drug']} × {w['trigger']}）：{w['warning']}")
            for sm in side_matches:
                med_sec.append(f"- **不良反应线索**：{sm}，建议记录发作与服药间隔时间，复诊时向医师反馈。")
            sections.append("\n".join(med_sec))
        elif med and med.get("medications") and intent.intent_type == "medication_safety":
            names = "、".join(x["drug_name"] for x in med["medications"])
            sections.append(
                f"### 用药安全核查结果\n当前档案在服药物：**{names}**。本次咨询未检出直接高危相互作用，请继续规律服药 [G-MED-05]。"
            )

        if hits:
            g_sec = ["### 权威临床指南循证建议（ChromaDB 向量检索）"]
            for h in hits:
                g_sec.append(f"- **[{h['code']}] {h['title']}**（{h['source_org']}，相关性 {h['score']:.2f}）：{h['content']}")
            sections.append("\n".join(g_sec))
        elif rag.get("coverage_gap"):
            sections.append(
                "### 知识库覆盖说明（严谨拒答提示）\n"
                "本地 ChromaDB 临床指南向量库暂未检索到高于相关性阈值（0.25）的权威条款。为避免医疗幻觉，系统拒绝外推编造，建议咨询线下专科医师。"
            )

        sections.append(
            "### 下一步居家行动建议\n"
            "1. 坚持每日早晚静坐 5 分钟规范测量并记录核心体征，持续追踪干预趋势；\n"
            "2. 保证每晚 7 小时以上规律睡眠、低盐低 GI 膳食并循序渐进开展中等强度有氧运动；\n"
            "3. 如异常持续超过 1 周或出现明显不适，请携带可解释轨迹或生成的健康评估报告前往门诊复核。"
        )

        follow_ups = self._build_follow_ups(intent, trend, med_warnings)
        return LLMResponse(
            content="\n\n".join(sections),
            engine_mode="offline_deterministic",
            follow_ups=follow_ups,
        )

    def _build_follow_ups(self, intent: IntentAnalysis, trend: dict, med_warnings: list) -> list[str]:
        if intent.intent_type == "medication_safety":
            return [
                "帮我生成近30天的综合健康评估报告，方便带去门诊复查",
                "调用 MCP 专科工具评估我未来 10 年心血管综合风险",
                "结合我近14天的血压和血糖趋势，评估当前控病达标率",
            ]
        return [
            "调用 MCP 专科工具评估我未来 10 年的心血管综合代谢风险",
            "为我生成一份近30天的结构化健康评估报告",
            "核查我目前在服药物和布洛芬或西柚之间是否有相互作用风险",
        ]


class OpenAICompatibleLLMProvider(BaseLLMProvider):
    """Calls local Ollama or any OpenAI-compatible API via official openai.AsyncOpenAI SDK with timeout circuit breaker."""

    def __init__(self, fallback: OfflineDeterministicClinicalProvider):
        self.fallback = fallback

    def _is_local_url(self) -> bool:
        return ("127.0.0.1" in settings.llm_base_url) or ("localhost" in settings.llm_base_url)

    def _build_client(self, timeout_sec: float | None = None) -> AsyncOpenAI:
        t = timeout_sec or settings.llm_timeout_sec
        http_client = httpx.AsyncClient(trust_env=False, timeout=t) if self._is_local_url() else None
        return AsyncOpenAI(
            api_key=settings.llm_api_key or "ollama",
            base_url=settings.llm_base_url,
            timeout=t,
            http_client=http_client,
        )

    def _engine_tag(self) -> str:
        if "11434" in settings.llm_base_url or settings.llm_mode == "ollama":
            return f"ollama:{settings.llm_model}"
        return f"openai:{settings.llm_model}"

    def _is_thinking_capable_model(self) -> bool:
        m = settings.llm_model.lower()
        return ("qwen3" in m) or ("deepseek-r1" in m)

    def _apply_reasoning_control(self, kwargs: dict[str, Any], enable_think: bool) -> None:
        """Pass OpenAI-standard reasoning_effort='none' for Qwen3 on Ollama /v1 to suppress latent thinking tokens (33x faster)."""
        if self._is_thinking_capable_model() and not enable_think:
            kwargs["reasoning_effort"] = "none"

    def _build_synthesis_messages(
        self,
        sanitized_query: str,
        evidence: dict[str, Any],
        history: list[dict],
    ) -> list[dict[str, str]]:
        system_prompt = (
            "你是 openCHA-CN 临床健康辅助智能体。你只能严格依据下方【本地/MCP 工具观测证据】回答用户健康问题：\n"
            "1. 严禁编造监测数值或作出法定临床确诊结论，严禁建议用户自行停药或更改处方剂量；\n"
            "2. 必须在建议中以 [指南编号] 形式显式标注引用的临床指南来源（例如 [G-HTN-01]）；\n"
            "3. 若 guideline_hits 为空且 coverage_gap 为 true，必须诚实说明本地指南库未覆盖该主题并建议咨询专科医师，切勿编造；\n"
            "4. 若有 mcp_cvd_risk 数据或 medication_check 警示，请重点结合用户体征趋势进行结构化解读；\n"
            "5. 使用清晰分点的中文 Markdown 回复，语气专业、温和、精炼（控制在 550 字以内）。"
        )
        compact_evidence = {
            "profile": (evidence.get("ehr_vitals_query") or {}).get("profile"),
            "trend_summary": (evidence.get("vitals_trend_analyzer") or {}),
            "mcp_cvd_risk": (evidence.get("bmi_cvd_risk_calculator") or {}),
            "mcp_egfr_ckd": (evidence.get("egfr_ckd_calculator") or {}),
            "mcp_dash_sodium": (evidence.get("dash_sodium_budget_planner") or {}),
            "guideline_hits": (evidence.get("clinical_guideline_rag") or {}).get("hits", []),
            "coverage_gap": (evidence.get("clinical_guideline_rag") or {}).get("coverage_gap", False),
            "medication_check": (evidence.get("medication_interaction_checker") or {}),
        }
        user_payload = (
            f"【脱敏后用户提问】\n{sanitized_query}\n\n"
            f"【工具观测证据（JSON）】\n{json.dumps(compact_evidence, ensure_ascii=False)}"
        )

        messages: list[dict[str, str]] = [{"role": "system", "content": system_prompt}]
        for turn in history[-4:]:
            messages.append({"role": turn["role"], "content": turn["content"][:400]})
        messages.append({"role": "user", "content": user_payload})
        return messages

    async def plan_intent_and_tools(
        self,
        sanitized_query: str,
        history: list[dict],
        available_tools: list[dict],
        has_pending_clarification: bool = False,
    ) -> LLMPlanSchema | None:
        """Dynamic Intent Understanding + Tool Selection via JSON Structured Output."""
        tools_brief = "\n".join(
            f"- {t['name']}（{t['skill_group']} / {t['protocol']}）：{t['description']}"
            for t in available_tools
        )
        system_prompt = (
            "你是 openCHA-CN 医疗智能体的核心任务规划器（Planner）。\n"
            "请根据用户脱敏后的提问、上下文和当前注册表中的可用工具，严格输出一个 JSON 对象（不要输出任何 Markdown 代码块以外的解释）。\n\n"
            f"【当前可用工具注册表】\n{tools_brief}\n\n"
            "【规划规则】\n"
            "1. intent_type 必须为以下之一：clarification_needed | report_generation | medication_safety | vitals_analysis | lifestyle_qa。\n"
            "2. 仅当用户表达极度宽泛且缺少具体症状/指标/诉求（如'我最近不太舒服'、'帮我看看'、'你好'）且 has_pending_clarification=false 时，才设 needs_clarification=true 并给出 3~4 条具体快捷选项 clarification_options。\n"
            "3. 若用户询问个人血压/血糖/心率/睡眠/头晕趋势分析，intent_type='vitals_analysis'，selected_tools 必须包含 ehr_vitals_query, vitals_trend_analyzer, clinical_guideline_rag（如涉及用药再加 medication_interaction_checker）。\n"
            "4. 若用户问药物相互作用/布洛芬/西柚/停药/副作用，intent_type='medication_safety'，selected_tools 包含 ehr_vitals_query, medication_interaction_checker, clinical_guideline_rag。\n"
            "5. 若用户问心血管10年风险/BMI/代谢风险/MCP工具（未要求生成完整月报/周报），intent_type='vitals_analysis'，selected_tools 必须包含 ehr_vitals_query, vitals_trend_analyzer, bmi_cvd_risk_calculator, clinical_guideline_rag（不要选 health_report_generator）。\n"
            "6. 若用户要求生成健康报告/周报/月报，intent_type='report_generation'，selected_tools 包含 ehr_vitals_query, vitals_trend_analyzer, clinical_guideline_rag, medication_interaction_checker, bmi_cvd_risk_calculator, health_report_generator。\n"
            "7. 若是一般慢病科普/饮食/运动咨询或超纲知识问题，intent_type='lifestyle_qa'，selected_tools 包含 clinical_guideline_rag（如需结合档案加 ehr_vitals_query）。\n"
            "8. focus_categories 从 ['高血压','糖尿病','高血脂','高尿酸','睡眠','用药','心血管','呼吸','综合'] 中选择 1~3 个。\n"
            "9. JSON 键必须严格为：intent_type, confidence, needs_clarification, clarification_prompt, clarification_options, days_window, focus_categories, selected_tools, reasoning。"
        )
        recent = [{"role": t["role"], "content": t["content"][:200]} for t in history[-2:]]
        user_msg = json.dumps(
            {
                "sanitized_query": sanitized_query,
                "has_pending_clarification": has_pending_clarification,
                "recent_history": recent,
            },
            ensure_ascii=False,
        )
        # Dual-insurance think suppression for Qwen3 Planner: extra_body={"think": False} + /no_think directive
        if self._is_thinking_capable_model() and not settings.llm_think_planner:
            user_msg += "\n/no_think"
        try:
            client = self._build_client(timeout_sec=settings.llm_planner_timeout_sec)
            kwargs: dict[str, Any] = {
                "model": settings.llm_model,
                "messages": [
                    {"role": "system", "content": system_prompt},
                    {"role": "user", "content": user_msg},
                ],
                "temperature": 0.05,
                "response_format": {"type": "json_object"},
            }
            self._apply_reasoning_control(kwargs, settings.llm_think_planner)
            completion = await client.chat.completions.create(**kwargs)
            raw = _strip_think_tags(completion.choices[0].message.content or "")
            data = json.loads(raw)
            valid_intents = {
                "clarification_needed",
                "report_generation",
                "medication_safety",
                "vitals_analysis",
                "lifestyle_qa",
            }
            if data.get("intent_type") not in valid_intents:
                data["intent_type"] = "vitals_analysis"
            return LLMPlanSchema.model_validate(data)
        except Exception:
            return None

    async def synthesize(
        self,
        sanitized_query: str,
        intent: IntentAnalysis,
        evidence: dict[str, Any],
        history: list[dict],
    ) -> LLMResponse:
        if intent.is_emergency or (evidence.get("health_report_generator") or {}).get("markdown_content"):
            return await self.fallback.synthesize(sanitized_query, intent, evidence, history)

        messages = self._build_synthesis_messages(sanitized_query, evidence, history)
        if self._is_thinking_capable_model() and not settings.llm_think_synthesis:
            messages[-1]["content"] += "\n/no_think"
        t0 = time.perf_counter()
        try:
            client = self._build_client()
            kwargs: dict[str, Any] = {
                "model": settings.llm_model,
                "messages": messages,
                "temperature": 0.25,
            }
            self._apply_reasoning_control(kwargs, settings.llm_think_synthesis)
            completion = await client.chat.completions.create(**kwargs)
            text = _strip_think_tags(completion.choices[0].message.content or "")
            follow_ups = self.fallback._build_follow_ups(
                intent,
                evidence.get("vitals_trend_analyzer") or {},
                (evidence.get("medication_interaction_checker") or {}).get("warnings", []),
            )
            return LLMResponse(
                content=text,
                engine_mode=self._engine_tag(),
                follow_ups=follow_ups,
                ttft_ms=max(1, int((time.perf_counter() - t0) * 1000)),
                model_name=settings.llm_model,
            )
        except Exception as exc:
            fb = await self.fallback.synthesize(sanitized_query, intent, evidence, history)
            fb.engine_mode = "offline_fallback_timeout"
            fb.fallback_reason = f"大模型调用超时或不可用（{type(exc).__name__}），熔断器已自动切换至本地确定性推理引擎"
            return fb

    async def synthesize_stream(
        self,
        sanitized_query: str,
        intent: IntentAnalysis,
        evidence: dict[str, Any],
        history: list[dict],
    ) -> AsyncGenerator[dict[str, Any], None]:
        """True Token-by-Token SSE streaming via OpenAI-compatible stream=True with automatic circuit-breaker fallback."""
        if intent.is_emergency or (evidence.get("health_report_generator") or {}).get("markdown_content"):
            fb = await self.fallback.synthesize(sanitized_query, intent, evidence, history)
            yield {"type": "delta", "delta": fb.content}
            yield {"type": "done", "response": fb}
            return

        messages = self._build_synthesis_messages(sanitized_query, evidence, history)
        if self._is_thinking_capable_model() and not settings.llm_think_synthesis:
            messages[-1]["content"] += "\n/no_think"
        t0 = time.perf_counter()
        ttft_ms: int | None = None
        chunks: list[str] = []
        in_think_block = False

        try:
            client = self._build_client()
            kwargs: dict[str, Any] = {
                "model": settings.llm_model,
                "messages": messages,
                "temperature": 0.25,
                "stream": True,
            }
            self._apply_reasoning_control(kwargs, settings.llm_think_synthesis)
            stream = await client.chat.completions.create(**kwargs)
            async for part in stream:
                if not part.choices:
                    continue
                delta = part.choices[0].delta.content
                if not delta:
                    continue
                # Stream-safe guard against any residual <think>...</think> tokens
                if "<think>" in delta:
                    in_think_block = True
                    delta = delta.split("<think>", 1)[0]
                if in_think_block:
                    if "</think>" in delta:
                        in_think_block = False
                        delta = delta.split("</think>", 1)[1]
                    else:
                        continue
                if delta:
                    if ttft_ms is None:
                        ttft_ms = max(1, int((time.perf_counter() - t0) * 1000))
                    chunks.append(delta)
                    yield {"type": "delta", "delta": delta}

            full_text = _strip_think_tags("".join(chunks))
            if not full_text:
                raise RuntimeError("Empty stream from LLM")
            follow_ups = self.fallback._build_follow_ups(
                intent,
                evidence.get("vitals_trend_analyzer") or {},
                (evidence.get("medication_interaction_checker") or {}).get("warnings", []),
            )
            yield {
                "type": "done",
                "response": LLMResponse(
                    content=full_text,
                    engine_mode=self._engine_tag(),
                    follow_ups=follow_ups,
                    ttft_ms=ttft_ms,
                    model_name=settings.llm_model,
                ),
            }
        except Exception as exc:
            fb = await self.fallback.synthesize(sanitized_query, intent, evidence, history)
            fb.engine_mode = "offline_fallback_timeout"
            fb.fallback_reason = f"大模型流式调用超时或不可用（{type(exc).__name__}），熔断器已自动切换至本地确定性推理引擎"
            if not chunks:
                yield {"type": "delta", "delta": fb.content}
            yield {"type": "done", "response": fb}


class LLMAdapter:
    """Facade selecting between local Ollama/OpenAI-compatible AsyncOpenAI provider and Offline deterministic engine."""

    def __init__(self):
        self.offline = OfflineDeterministicClinicalProvider()
        self.remote = OpenAICompatibleLLMProvider(self.offline)
        self._ollama_probe_ts: float = 0.0
        self._ollama_online: bool = False

    def is_remote_available(self) -> bool:
        if settings.llm_mode == "offline":
            return False
        if not settings.llm_api_key and "11434" not in settings.llm_base_url:
            return False
        # Fast cached probe when targeting local Ollama so offline machines don't wait for timeout
        if "11434" in settings.llm_base_url:
            now = time.monotonic()
            if now - self._ollama_probe_ts > 15.0:
                self._ollama_probe_ts = now
                try:
                    tags_url = settings.llm_base_url.replace("/v1", "") + "/api/tags"
                    with httpx.Client(trust_env=False, timeout=2.0) as hc:
                        r = hc.get(tags_url)
                    if r.status_code == 200:
                        models = [m.get("name", "") for m in (r.json().get("models") or [])]
                        self._ollama_online = any(
                            settings.llm_model == m or m.startswith(settings.llm_model.split(":")[0])
                            for m in models
                        )
                    else:
                        self._ollama_online = False
                except Exception:
                    self._ollama_online = False
            return self._ollama_online
        return True

    def active_mode_label(self) -> str:
        if self.is_remote_available():
            return self.remote._engine_tag()
        return "offline_deterministic"

    def resolve_provider(self, force_offline: bool = False) -> BaseLLMProvider:
        if force_offline or not self.is_remote_available():
            return self.offline
        return self.remote

    async def plan_intent_and_tools(
        self,
        sanitized_query: str,
        history: list[dict],
        available_tools: list[dict],
        has_pending_clarification: bool = False,
        force_offline: bool = False,
    ) -> LLMPlanSchema | None:
        if force_offline or not settings.llm_planner_enabled or not self.is_remote_available():
            return None
        return await self.remote.plan_intent_and_tools(
            sanitized_query=sanitized_query,
            history=history,
            available_tools=available_tools,
            has_pending_clarification=has_pending_clarification,
        )

    async def synthesize(
        self,
        sanitized_query: str,
        intent: IntentAnalysis,
        evidence: dict[str, Any],
        history: list[dict],
        force_offline: bool = False,
    ) -> LLMResponse:
        provider = self.resolve_provider(force_offline=force_offline)
        return await provider.synthesize(sanitized_query, intent, evidence, history)

    async def synthesize_stream(
        self,
        sanitized_query: str,
        intent: IntentAnalysis,
        evidence: dict[str, Any],
        history: list[dict],
        force_offline: bool = False,
    ) -> AsyncGenerator[dict[str, Any], None]:
        provider = self.resolve_provider(force_offline=force_offline)
        if isinstance(provider, OpenAICompatibleLLMProvider):
            async for item in provider.synthesize_stream(sanitized_query, intent, evidence, history):
                yield item
        else:
            t0 = time.perf_counter()
            resp = await provider.synthesize(sanitized_query, intent, evidence, history)
            resp.ttft_ms = max(1, int((time.perf_counter() - t0) * 1000))
            yield {"type": "delta", "delta": resp.content}
            yield {"type": "done", "response": resp}


llm_adapter = LLMAdapter()

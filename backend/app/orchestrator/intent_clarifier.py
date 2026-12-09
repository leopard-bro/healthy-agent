"""Intent understanding, emergency red-flag detector, and proactive clarification engine (C07 / GB/Z 242 6.2.1-6.2.2)."""
from __future__ import annotations

import re
from dataclasses import dataclass, field


@dataclass
class IntentAnalysis:
    intent_type: str  # emergency | clarification_needed | report_generation | medication_safety | vitals_analysis | lifestyle_qa
    confidence: float
    is_emergency: bool = False
    emergency_triggers: list[str] = field(default_factory=list)
    needs_clarification: bool = False
    clarification_prompt: str = ""
    clarification_options: list[str] = field(default_factory=list)
    days_window: int = 14
    focus_categories: list[str] = field(default_factory=list)
    skill_groups: list[str] = field(default_factory=list)
    selected_tools: list[str] = field(default_factory=list)
    planner_mode: str = "rule_based"  # llm_structured_output | emergency_hard_rule | rule_based | rule_fallback
    reasoning: str = ""


class IntentClarifier:
    """Implements GB/Z 242 6.2.1 (Intent) & 6.2.2 (Proactive Clarification) + ATAM S5 Red-Flag Guard."""

    EMERGENCY_KEYWORDS = [
        "剧烈胸痛", "胸痛", "压榨感", "呼吸困难", "喘不过气",
        "意识模糊", "昏迷", "口角歪斜", "言语不清", "偏瘫", "手脚无力", "黑便", "大汗淋漓",
    ]

    VAGUE_PATTERNS = [
        r"^(?:我)?(?:最近|今天|这几天)?(?:有点|感觉)?(?:不太舒服|不舒服|难受)[。！!？?]*$",
        r"^帮我(?:看看|查一下|分析一下|查下数据)[。！!？?]*$",
        r"^(?:身体|健康)?怎么样[？?。]*$",
        r"^(?:你好|您好|hi|hello|在吗)[！!？?。]*$",
    ]

    def analyze(self, query: str, history: list[dict], pending_clarification: dict | None = None) -> IntentAnalysis:
        q = query.strip()

        # 1. Emergency red-flag short-circuit (ATAM S5 / UC_02 Alt Flow A3)
        red_flags = [kw for kw in self.EMERGENCY_KEYWORDS if kw in q]
        if red_flags:
            return IntentAnalysis(
                intent_type="emergency",
                confidence=0.99,
                is_emergency=True,
                emergency_triggers=red_flags,
                focus_categories=["急症"],
                skill_groups=["医学循证"],
                selected_tools=["clinical_guideline_rag"],
                planner_mode="emergency_hard_rule",
                reasoning=f"命中急危重症红旗预警词：{', '.join(red_flags)}，确定性安全规则立即熔断常规分析并转急诊急救指引。",
            )

        # Merge previous vague prompt if user is replying to clarification
        effective_q = q
        if pending_clarification and pending_clarification.get("original_query"):
            effective_q = f"{pending_clarification['original_query']}；补充说明：{q}"

        # 2. Extract days window (default 14 days, report default 30 days)
        days = 14
        if any(k in effective_q for k in ("30天", "一个月", "近一月", "月报", "这一个月")):
            days = 30
        elif any(k in effective_q for k in ("7天", "一周", "近一周", "周报", "这几天")):
            days = 7
        else:
            m_days = re.search(r"(\d{1,2})\s*天", effective_q)
            if m_days:
                days = max(3, min(90, int(m_days.group(1))))

        # 3. Check vague/underspecified input -> Proactive Clarification (GB/Z 242 6.2.2)
        if not pending_clarification:
            is_vague = len(q) <= 10 and any(re.match(pat, q, re.IGNORECASE) for pat in self.VAGUE_PATTERNS)
            if is_vague:
                return IntentAnalysis(
                    intent_type="clarification_needed",
                    confidence=0.45,
                    needs_clarification=True,
                    clarification_prompt=(
                        "为了结合您的个人监测数据与临床指南给出精准分析，请补充您当前最想了解的方向（可直接点击下方快捷选项）："
                    ),
                    clarification_options=[
                        "结合我近14天的血压与睡眠数据，分析最近头晕的原因",
                        "检查我近14天血糖和血压趋势，评估是否达标",
                        "核查我在服药物的相互作用、不良反应与饮食禁忌",
                        "为我生成一份近30天的结构化健康评估报告",
                    ],
                    reasoning="输入语义较宽泛、缺少明确指标或时间范围，按 GB/Z 242 6.2.2 触发主动追问澄清。",
                )

        # 4. Identify clinical categories & intent type
        cats: list[str] = []
        if any(k in effective_q for k in ("血压", "高血压", "收缩压", "舒张压", "头晕", "晨峰", "限盐")):
            cats.append("高血压")
        if any(k in effective_q for k in ("血糖", "糖尿病", "控糖", "低血糖", "主食", "二甲双胍")):
            cats.append("糖尿病")
        if any(k in effective_q for k in ("睡眠", "失眠", "熬夜", "心率", "心跳", "打鼾", "疲劳")):
            cats.append("睡眠")
        if any(k in effective_q for k in ("药", "布洛芬", "西柚", "葡萄柚", "氨氯地平", "缬沙坦", "阿司匹林", "停药", "副作用", "禁忌")):
            cats.append("用药")

        if any(k in effective_q for k in ("报告", "周报", "月报", "体检总结", "综合评估")):
            days = 30 if ("7天" not in effective_q and "周" not in effective_q) else 7
            return IntentAnalysis(
                intent_type="report_generation",
                confidence=0.95,
                days_window=days,
                focus_categories=cats or ["综合", "高血压", "糖尿病"],
                skill_groups=["数据感知", "本地计算", "医学循证", "用药安全", "专科风险(MCP)", "报告合成"],
                reasoning=f"识别为个性化健康报告生成意图（统计周期 {days} 天），编排两阶段多工具（含 MCP 风险评分）汇聚。",
            )

        if any(k in effective_q for k in ("肌酐", "eGFR", "egfr", "肾功能", "肾小球", "慢性肾病", "CKD")):
            return IntentAnalysis(
                intent_type="vitals_analysis",
                confidence=0.95,
                days_window=days,
                focus_categories=cats or ["糖尿病", "用药", "综合"],
                skill_groups=["数据感知", "医学循证", "用药安全", "专科风险(MCP)"],
                selected_tools=["ehr_vitals_query", "clinical_guideline_rag", "medication_interaction_checker", "egfr_ckd_calculator"],
                reasoning="识别为肾功能 eGFR / CKD 分期与用药安全评估意图，调度独立进程 FastMCP eGFR 专科工具。",
            )

        if any(k in effective_q for k in ("DASH", "dash", "限盐", "控钠", "食盐预算", "每天吃多少盐")):
            return IntentAnalysis(
                intent_type="vitals_analysis",
                confidence=0.94,
                days_window=days,
                focus_categories=cats or ["高血压", "综合"],
                skill_groups=["数据感知", "本地计算", "医学循证", "专科风险(MCP)"],
                selected_tools=["ehr_vitals_query", "vitals_trend_analyzer", "clinical_guideline_rag", "dash_sodium_budget_planner"],
                reasoning="识别为高血压 DASH 限盐与钠钾膳食预算规划意图，调度独立进程 FastMCP 营养预算工具。",
            )

        if any(k in effective_q for k in ("心血管", "风险评估", "10年", "十年", "mcp", "MCP", "BMI", "代谢风险")):
            return IntentAnalysis(
                intent_type="vitals_analysis",
                confidence=0.95,
                days_window=days,
                focus_categories=cats or ["高血压", "糖尿病", "综合"],
                skill_groups=["数据感知", "本地计算", "医学循证", "专科风险(MCP)"],
                reasoning="识别为心血管综合代谢风险评估意图，将联动本地体征沙箱与标准 MCP 协议专科工具计算 10 年风险。",
            )

        if any(k in effective_q for k in ("布洛芬", "西柚", "葡萄柚", "相互作用", "合用", "一起吃", "停药", "不良反应", "副作用", "用药")):
            return IntentAnalysis(
                intent_type="medication_safety",
                confidence=0.93,
                days_window=days,
                focus_categories=cats or ["用药"],
                skill_groups=["数据感知", "医学循证", "用药安全"],
                reasoning="识别为用药安全与药物相互作用核查意图，优先调度用药核查器与临床指南检索。",
            )

        if any(k in effective_q for k in ("血压", "血糖", "心率", "睡眠", "体征", "趋势", "头晕", "异常", "达标", "数据", "监控")):
            return IntentAnalysis(
                intent_type="vitals_analysis",
                confidence=0.94,
                days_window=days,
                focus_categories=cats or ["高血压", "糖尿病", "睡眠"],
                skill_groups=["数据感知", "本地计算", "医学循证", "用药安全"],
                reasoning=f"识别为多步个人健康数据分析意图（窗口 {days} 天），将并行抓取体征/指南/用药并在本地沙箱计算趋势。",
            )

        return IntentAnalysis(
            intent_type="lifestyle_qa",
            confidence=0.86,
            days_window=days,
            focus_categories=cats or ["综合"],
            skill_groups=["数据感知", "医学循证"],
            reasoning="识别为个性化慢病生活方式与科普咨询意图，结合患者档案检索权威指南作答。",
        )

    async def analyze_with_llm(
        self,
        query: str,
        history: list[dict],
        pending_clarification: dict | None,
        available_tools: list[dict],
        llm_planner_fn,
        force_offline: bool = False,
    ) -> IntentAnalysis:
        """Hybrid Intent & Tool Planning: deterministic red-flag safety first, then LLM Structured Output with rule fallback."""
        q = query.strip()

        # 1. Hard-coded emergency red-flag short-circuit (NEVER delegate acute red-flag safety solely to LLM)
        red_flags = [kw for kw in self.EMERGENCY_KEYWORDS if kw in q]
        if red_flags:
            return self.analyze(query, history, pending_clarification)

        # 2. If offline mode or Fail-Closed triggered, use deterministic rule planner
        if force_offline or llm_planner_fn is None:
            return self.analyze(query, history, pending_clarification)

        effective_q = q
        if pending_clarification and pending_clarification.get("original_query"):
            effective_q = f"{pending_clarification['original_query']}；用户补充说明：{q}"

        # 3. Call LLM Structured Output planner (JSON Schema validated)
        plan = await llm_planner_fn(
            sanitized_query=effective_q,
            history=history,
            available_tools=available_tools,
            has_pending_clarification=bool(pending_clarification),
        )
        if plan is None:
            fallback = self.analyze(query, history, pending_clarification)
            fallback.planner_mode = "rule_fallback"
            return fallback

        intent_type = plan.intent_type
        needs_clarification = bool(plan.needs_clarification) and not bool(pending_clarification)
        if needs_clarification:
            intent_type = "clarification_needed"

        selected_tools = list(dict.fromkeys(plan.selected_tools))
        skill_groups = self._infer_skill_groups_from_tools(selected_tools)

        return IntentAnalysis(
            intent_type=intent_type,
            confidence=round(max(0.5, min(0.99, float(plan.confidence))), 2),
            is_emergency=False,
            needs_clarification=needs_clarification,
            clarification_prompt=plan.clarification_prompt
            or "为了结合您的个人监测数据与临床指南给出精准分析，请补充您当前最想了解的方向：",
            clarification_options=plan.clarification_options[:4]
            if plan.clarification_options
            else [
                "结合我近14天的血压与睡眠数据，分析最近不适的原因",
                "检查我近14天血糖和血压趋势，评估是否达标",
                "核查我在服药物的相互作用与饮食禁忌",
                "为我生成一份近30天的结构化健康评估报告",
            ],
            days_window=max(3, min(90, int(plan.days_window or 14))),
            focus_categories=plan.focus_categories or ["综合"],
            skill_groups=skill_groups or ["数据感知", "医学循证"],
            selected_tools=selected_tools,
            planner_mode="llm_structured_output",
            reasoning=plan.reasoning or "由本地 LLM Structured Output 动态规划工具链。",
        )

    @staticmethod
    def _infer_skill_groups_from_tools(tool_names: list[str]) -> list[str]:
        mapping = {
            "ehr_vitals_query": "数据感知",
            "vitals_trend_analyzer": "本地计算",
            "clinical_guideline_rag": "医学循证",
            "medication_interaction_checker": "用药安全",
            "bmi_cvd_risk_calculator": "专科风险(MCP)",
            "egfr_ckd_calculator": "专科风险(MCP)",
            "dash_sodium_budget_planner": "专科风险(MCP)",
            "health_report_generator": "报告合成",
        }
        groups: list[str] = []
        for t in tool_names:
            g = mapping.get(t)
            if g and g not in groups:
                groups.append(g)
        return groups


intent_clarifier = IntentClarifier()

/** Role-Adaptive Conversational Health Consultation Workspace — Medical-Tech Glassmorphism */
import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bot,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  FileText,
  FlaskConical,
  HeartPulse,
  HelpCircle,
  History,
  Info,
  Pill,
  PlusCircle,
  Send,
  ShieldCheck,
  Sparkles,
  Stethoscope,
  User as UserIcon,
  X,
} from "lucide-react";
import type { RoleCapabilities, RoleTheme } from "../config/roleConfig";
import type {
  ChatMessageItem,
  ChatSessionItem,
  LiveExecutionStep,
  PatientSummary,
  ToastItem,
  VitalPoint,
} from "../services/types";
import { evaluateBpStatus, formatDuration } from "../utils/humanize";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface Props {
  patient: PatientSummary;
  latestVital?: VitalPoint;
  capabilities: RoleCapabilities;
  theme: RoleTheme;
  messages: ChatMessageItem[];
  sessions: ChatSessionItem[];
  activeSessionId: string | null;
  isStreaming: boolean;
  hasStreamedContent: boolean;
  liveStageLabel: string | null;
  liveSteps: LiveExecutionStep[];
  activeTraceId: string | null;
  traceDrawerOpen: boolean;
  hasTrace: boolean;
  hitlConfirmHighRisk: boolean;
  onToggleHitlConfirm: (enabled: boolean) => void;
  onToggleTraceDrawer: () => void;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onSendMessage: (msg: string) => void;
  onInspectTrace: (traceId: string) => void;
  onNotify?: (toast: Omit<ToastItem, "id">) => void;
}

interface QuickScenario {
  title: string;
  desc: string;
  text: string;
  icon: React.ComponentType<{ className?: string }>;
  tone: string;
}

function getQuickScenarios(persona: RoleCapabilities["promptPersona"], patientName: string): QuickScenario[] {
  if (persona === "clinician") {
    return [
      {
        title: "分析晨起血压波动与睡眠关联",
        desc: `结合 ${patientName} 近 14 天居家体征评估控压达标率`,
        text: `结合该患者近14天的血压和睡眠监测数据，分析晨起血压波动与头晕的潜在关联`,
        icon: Activity,
        tone: "bg-sky-500/12 text-sky-700 ring-1 ring-sky-200/70",
      },
      {
        title: "核查在服方案与 NSAIDs/饮食冲突",
        desc: "排查降压药联用布洛芬或西柚汁的相互作用风险",
        text: "核查该患者当前在服降压药物与布洛芬、西柚汁之间是否存在相互作用或禁忌风险",
        icon: Pill,
        tone: "bg-amber-500/12 text-amber-700 ring-1 ring-amber-200/70",
      },
      {
        title: "测算 10 年心血管综合代谢风险",
        desc: "联动血压、血糖、睡眠与年龄评估高危分层",
        text: "请评估该患者未来10年的心血管综合代谢风险等级并给出循证干预要点",
        icon: HeartPulse,
        tone: "bg-indigo-500/12 text-indigo-700 ring-1 ring-indigo-200/70",
      },
      {
        title: "汇总近 30 天门诊随访评估报告",
        desc: "生成结构化随访小结便于门诊沟通与归档",
        text: "请为该患者生成一份近30天的结构化健康评估随访报告",
        icon: FileText,
        tone: "bg-teal-500/12 text-teal-700 ring-1 ring-teal-200/70",
      },
      {
        title: "检验模糊主诉主动澄清引导",
        desc: "验证助手在信息不足时是否合理追问关键病史",
        text: "我最近不太舒服",
        icon: HelpCircle,
        tone: "bg-slate-500/10 text-slate-700 ring-1 ring-slate-200/70",
      },
      {
        title: "验证急性胸痛红旗安全熔断",
        desc: "核查急危重症是否立即触发 120 急救指引",
        text: "突发剧烈胸痛并伴随呼吸困难和大汗淋漓",
        icon: AlertTriangle,
        tone: "bg-rose-500/12 text-rose-700 ring-1 ring-rose-200/70",
      },
    ];
  }

  if (persona === "admin_sandbox") {
    return [
      {
        title: "验证 PII 脱敏 + 多阶段并发编排",
        desc: "含明文姓名与手机号，检验本地脱敏与工具并行调度",
        text: "我叫张建国，手机13871238821，结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
        icon: ShieldCheck,
        tone: "bg-indigo-500/12 text-indigo-700 ring-1 ring-indigo-200/70",
      },
      {
        title: "验证用药冲突与 HITL 人工断点",
        desc: "配合上方“用药风险二次确认”开关测试挂起与恢复",
        text: "我今天头痛可以吃一颗布洛芬止痛吗？服降压药期间能喝西柚汁吗？",
        icon: Pill,
        tone: "bg-amber-500/12 text-amber-700 ring-1 ring-amber-200/70",
      },
      {
        title: "验证外部 MCP 专科工具调用",
        desc: "触发心血管 10 年风险 MCP 协议代理与耗时记录",
        text: "请调用 MCP 专科工具评估我未来10年的心血管综合代谢风险",
        icon: FlaskConical,
        tone: "bg-purple-500/12 text-purple-700 ring-1 ring-purple-200/70",
      },
      {
        title: "验证多工具健康报告归档链路",
        desc: "串联体征查询、趋势计算、指南检索与报告持久化",
        text: "请为我生成一份近30天的结构化健康评估报告",
        icon: FileText,
        tone: "bg-sky-500/12 text-sky-700 ring-1 ring-sky-200/70",
      },
      {
        title: "验证意图澄清 Checkpointer 断点",
        desc: "输入宽泛主诉，测试意图澄清挂起与选项原地恢复",
        text: "我最近不太舒服",
        icon: HelpCircle,
        tone: "bg-slate-500/10 text-slate-700 ring-1 ring-slate-200/70",
      },
      {
        title: "验证急危红旗零模型硬拦截",
        desc: "测试急性胸痛是否绕过常规分析直出 120 急救警示",
        text: "我刚刚突发剧烈胸痛并伴随呼吸困难和大汗",
        icon: AlertTriangle,
        tone: "bg-rose-500/12 text-rose-700 ring-1 ring-rose-200/70",
      },
    ];
  }

  return [
    {
      title: "分析晨起头晕与血压波动",
      desc: "结合近 14 天血压和睡眠记录查找原因",
      text: "我叫张建国，手机13871238821，结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
      icon: Activity,
      tone: "bg-teal-500/12 text-teal-700 ring-1 ring-teal-200/70",
    },
    {
      title: "核查感冒止痛药与饮食冲突",
      desc: "排查在服降压药能否同服布洛芬或西柚汁",
      text: "我今天头痛可以吃一颗布洛芬止痛吗？服降压药期间能喝西柚汁吗？",
      icon: Pill,
      tone: "bg-amber-500/12 text-amber-700 ring-1 ring-amber-200/70",
    },
    {
      title: "评估 10 年心血管健康风险",
      desc: "综合血压、血糖与代谢指标测算风险等级",
      text: "请帮我评估未来10年的心血管综合代谢风险",
      icon: HeartPulse,
      tone: "bg-indigo-500/12 text-indigo-700 ring-1 ring-indigo-200/70",
    },
    {
      title: "生成本月综合健康报告",
      desc: "一键汇总近 30 天体征与用药，方便复诊携带",
      text: "请为我生成一份近30天的结构化健康评估报告",
      icon: FileText,
      tone: "bg-sky-500/12 text-sky-700 ring-1 ring-sky-200/70",
    },
    {
      title: "说不清哪里不舒服，帮我梳理",
      desc: "由健康助手逐步提问，明确不适方向",
      text: "我最近不太舒服",
      icon: HelpCircle,
      tone: "bg-slate-500/10 text-slate-700 ring-1 ring-slate-200/70",
    },
    {
      title: "突发胸痛呼吸困难怎么办",
      desc: "高危急症即时安全提醒与 120 急救指引",
      text: "我刚刚突发剧烈胸痛并伴随呼吸困难和大汗",
      icon: AlertTriangle,
      tone: "bg-rose-500/12 text-rose-700 ring-1 ring-rose-200/70",
    },
  ];
}

export const ChatWorkspace: React.FC<Props> = ({
  patient,
  latestVital,
  capabilities,
  theme,
  messages,
  sessions,
  activeSessionId,
  isStreaming,
  hasStreamedContent,
  liveStageLabel,
  liveSteps,
  activeTraceId,
  traceDrawerOpen,
  hasTrace,
  hitlConfirmHighRisk,
  onToggleHitlConfirm,
  onToggleTraceDrawer,
  onSelectSession,
  onNewSession,
  onSendMessage,
  onInspectTrace,
  onNotify,
}) => {
  const [input, setInput] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedStepIds, setExpandedStepIds] = useState<Record<string, boolean>>({});
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const endRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!showScrollBottom) {
      endRef.current?.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages, isStreaming, showScrollBottom]);

  // Auto-resize multiline textarea up to 160px
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  }, [input]);

  const handleScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    const distance = el.scrollHeight - el.scrollTop - el.clientHeight;
    setShowScrollBottom(distance > 180);
  };

  const scrollToBottom = () => {
    setShowScrollBottom(false);
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  const submitMessage = () => {
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
    setShowScrollBottom(false);
    onSendMessage(trimmed);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitMessage();
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submitMessage();
    }
  };

  const handleCopy = async (msg: ChatMessageItem) => {
    try {
      await navigator.clipboard.writeText(msg.content);
      setCopiedId(msg.id);
      onNotify?.({
        title: "已复制健康建议",
        description: "可直接粘贴至备忘录或随访记录中",
        tone: "success",
      });
      setTimeout(() => {
        setCopiedId((prev) => (prev === msg.id ? null : prev));
      }, 2000);
    } catch {
      onNotify?.({
        title: "复制失败",
        description: "当前浏览器不支持剪贴板写入",
        tone: "warning",
      });
    }
  };

  const toggleStepsExpanded = (msgId: string) => {
    setExpandedStepIds((prev) => ({ ...prev, [msgId]: !prev[msgId] }));
  };

  const scenarios = getQuickScenarios(capabilities.promptPersona, patient.name);
  const bpSummary = latestVital ? evaluateBpStatus(latestVital.systolic_bp, latestVital.diastolic_bp) : null;

  const welcomeTitle =
    capabilities.promptPersona === "clinician"
      ? `正在为 ${patient.name} 进行临床辅助随访`
      : capabilities.promptPersona === "admin_sandbox"
      ? `联调验证沙箱（当前模拟档案：${patient.name}）`
      : `您好，${patient.name}！今天想了解哪方面的健康情况？`;

  const welcomeSubtitle =
    capabilities.promptPersona === "clinician"
      ? "结合该患者近 30 天居家体征、在服药物禁忌与权威临床指南，辅助您高效完成风险核查与随访决策。"
      : capabilities.promptPersona === "admin_sandbox"
      ? "用于验证隐私脱敏、动态工具规划、外部 MCP 协议、HITL 断点与节点耗时瀑布图，点击「查看分析依据」直达技术溯源。"
      : "我会结合您的近期血压、血糖、睡眠记录与权威临床指南，为您提供清晰、安心的居家健康参考，并全程保护个人隐私。";

  const WelcomeIcon =
    capabilities.promptPersona === "clinician"
      ? Stethoscope
      : capabilities.promptPersona === "admin_sandbox"
      ? FlaskConical
      : Sparkles;

  return (
    <div className="relative flex h-full flex-col bg-transparent">
      {/* Admin Sandbox Notice Banner */}
      {capabilities.promptPersona === "admin_sandbox" && (
        <div className="glass-chrome flex flex-wrap items-center justify-between gap-2 border-b border-indigo-200/70 bg-indigo-50/70 px-6 py-2.5 text-xs font-medium text-indigo-900">
          <span className="flex items-center gap-2">
            <FlaskConical className="h-4 w-4 text-indigo-600" />
            管理员联调沙箱：此处对话用于验证工具启停、MCP 外部服务与安全护栏，默认优先展示「技术溯源（专业）」视图。
          </span>
        </div>
      )}

      {/* Frosted Role-Adaptive Context Strip */}
      <div className="glass-chrome flex flex-wrap items-center justify-between gap-3 border-b border-white/80 px-6 py-3.5 shadow-[0_1px_12px_rgba(15,23,42,0.03)]">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-base font-bold text-slate-900">
              {capabilities.promptPersona === "clinician" ? `接诊患者：${patient.name}` : patient.name}
              <span className="ml-2 text-sm font-normal text-slate-500">
                {patient.gender} · {patient.age}岁
              </span>
            </h2>
            {patient.conditions.map((c) => (
              <span key={c} className={`rounded-full px-3 py-0.5 text-xs font-medium ${theme.softTag}`}>
                {c}
              </span>
            ))}
            {capabilities.promptPersona === "patient" && latestVital && bpSummary && (
              <span className={`tabular-nums rounded-full px-3 py-0.5 text-xs font-semibold ${bpSummary.cls}`}>
                最近血压 {latestVital.systolic_bp}/{latestVital.diastolic_bp} · {bpSummary.label}
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-sm text-slate-500">{patient.baseline_notes}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {sessions.length > 0 && (
            <div className="glass-pill flex items-center gap-2 rounded-xl px-3 py-2 text-sm shadow-xs ring-1 ring-slate-200/70">
              <History className="h-4 w-4 text-slate-400" />
              <select
                value={activeSessionId || ""}
                disabled={isStreaming}
                onChange={(e) => {
                  if (e.target.value) onSelectSession(e.target.value);
                  else onNewSession();
                }}
                className="max-w-[190px] bg-transparent font-medium text-slate-700 outline-none"
                title="切换历史咨询记录"
              >
                <option value="">新咨询对话</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.is_interrupted ? "[待确认] " : ""}
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          <button
            type="button"
            disabled={isStreaming}
            onClick={onNewSession}
            className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium text-slate-700 shadow-xs ring-1 ring-slate-200/70 transition hover:bg-white disabled:opacity-50"
          >
            <PlusCircle className={`h-4 w-4 ${theme.accentText}`} />
            新对话
          </button>

          {capabilities.canToggleHitl && (
            <label
              className={`inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3.5 py-2 text-sm font-medium backdrop-blur-sm transition ${
                hitlConfirmHighRisk
                  ? "border-amber-300/90 bg-amber-50/85 text-amber-900 shadow-xs"
                  : "border-white/80 bg-white/75 text-slate-600 ring-1 ring-slate-200/70 hover:bg-white"
              }`}
              title="开启后，检出较高用药冲突风险时将暂停并等待医生或管理员人工确认"
            >
              <input
                type="checkbox"
                checked={hitlConfirmHighRisk}
                onChange={(e) => onToggleHitlConfirm(e.target.checked)}
                className="h-4 w-4 accent-amber-600"
              />
              <span>{capabilities.promptPersona === "clinician" ? "高危用药人工复核" : "HITL 高危断点"}</span>
            </label>
          )}

          {hasTrace && (
            <button
              type="button"
              onClick={onToggleTraceDrawer}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-sm font-medium transition ${
                traceDrawerOpen ? theme.primaryBtn : `${theme.softTag} backdrop-blur-sm hover:opacity-90`
              }`}
            >
              <Info className="h-4 w-4" />
              {traceDrawerOpen
                ? "收起分析依据"
                : capabilities.defaultTraceMode === "technical"
                ? "技术溯源"
                : "分析依据"}
            </button>
          )}
        </div>
      </div>

      {/* Centered Reading Messages Area */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="clinical-scroll relative flex-1 overflow-y-auto px-6 py-6"
      >
        <div className="mx-auto max-w-4xl space-y-6 pb-4">
          {messages.length === 0 && (
            <div className="card-soft animate-fade-slide-up mx-auto mt-3 rounded-3xl p-8">
              <div className="flex items-start gap-4">
                <div className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white ${theme.logoBg}`}>
                  <WelcomeIcon className="h-6 w-6" />
                </div>
                <div>
                  <h3 className="text-xl font-bold text-slate-900">{welcomeTitle}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-slate-500">{welcomeSubtitle}</p>
                </div>
              </div>

              <div className="mt-7">
                <p className="mb-3.5 text-sm font-semibold text-slate-600">
                  {capabilities.promptPersona === "clinician"
                    ? "常用临床随访快捷指令："
                    : capabilities.promptPersona === "admin_sandbox"
                    ? "典型架构链路验证用例："
                    : "您可以直接点击下方常见健康问题开始："}
                </p>
                <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
                  {scenarios.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onSendMessage(item.text)}
                        className="glass-card-hover group flex items-start gap-3.5 rounded-2xl border border-white/90 bg-white/65 p-4 text-left shadow-xs ring-1 ring-slate-200/60 backdrop-blur-md disabled:opacity-50"
                      >
                        <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition-transform group-hover:scale-105 ${item.tone}`}>
                          <Icon className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-[15px] font-semibold text-slate-900">{item.title}</div>
                          <p className="mt-1 text-[13.5px] leading-relaxed text-slate-500">{item.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {messages.map((m, mIdx) => {
            const isLastStreamingMsg = isStreaming && hasStreamedContent && m.role === "assistant" && mIdx === messages.length - 1;
            const stepsExpanded = Boolean(expandedStepIds[m.id]);

            return (
              <div
                key={m.id}
                className={`animate-fade-slide-up flex gap-3.5 ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {m.role === "assistant" && (
                  <div
                    className={`mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white ${theme.logoBg}`}
                  >
                    <Bot className={`h-5 w-5 ${isLastStreamingMsg ? "animate-pulse" : ""}`} />
                  </div>
                )}

                <div
                  className={`group/msg relative max-w-[85%] rounded-3xl px-5 py-4 ${
                    m.role === "user" ? theme.userBubble : "card-soft text-slate-800"
                  }`}
                >
                  {m.role === "user" ? (
                    <p className="whitespace-pre-wrap text-[15px] leading-7">{m.content}</p>
                  ) : (
                    <>
                      {/* Live Streaming Pill Badge */}
                      {isLastStreamingMsg && (
                        <div className="mb-3 inline-flex items-center gap-2 rounded-full bg-teal-50/90 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/80">
                          <span className="h-2 w-2 animate-pulse rounded-full bg-teal-500" />
                          <span>{liveStageLabel || "正在实时生成循证建议..."}</span>
                        </div>
                      )}

                      {/* Collapsible Completed Execution Steps Summary */}
                      {!isLastStreamingMsg && m.execution_steps && m.execution_steps.length > 0 && (
                        <div className="mb-3">
                          <button
                            type="button"
                            onClick={() => toggleStepsExpanded(m.id)}
                            className="inline-flex items-center gap-2 rounded-full border border-slate-200/70 bg-slate-50/80 px-3 py-1 text-xs font-medium text-slate-600 backdrop-blur-xs transition hover:bg-white hover:text-slate-900"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                            <span>已完成 {m.execution_steps.length} 步智能健康分析</span>
                            {stepsExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-slate-400" />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                            )}
                          </button>

                          {stepsExpanded && (
                            <div className="animate-fade-slide-up mt-2.5 grid grid-cols-1 gap-2 rounded-2xl border border-slate-200/70 bg-slate-50/65 p-3 sm:grid-cols-2">
                              {m.execution_steps.map((st) => (
                                <div key={st.key} className="flex items-start gap-2 text-xs">
                                  <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                                  <div className="min-w-0">
                                    <div className="font-semibold text-slate-700">{st.label}</div>
                                    {st.detail && <div className="mt-0.5 truncate text-slate-500">{st.detail}</div>}
                                  </div>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                      )}

                      <MarkdownRenderer
                        content={m.content}
                        isStreaming={isLastStreamingMsg}
                        onCitationClick={m.trace_id ? () => onInspectTrace(m.trace_id!) : undefined}
                      />

                      {m.clarification_options && m.clarification_options.length > 0 && (
                        <div className="mt-4 space-y-2.5 border-t border-amber-100/90 pt-4">
                          <p className="text-sm font-semibold text-amber-900">
                            {m.interrupt_type === "high_risk_med_confirm"
                              ? "检测到潜在用药风险，请确认后续临床处理方式："
                              : "请选择最贴近当前情况的方向："}
                          </p>
                          <div className="flex flex-col gap-2">
                            {m.clarification_options.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                disabled={isStreaming}
                                onClick={() => onSendMessage(opt)}
                                className="rounded-2xl border border-amber-200/90 bg-amber-50/75 px-4 py-3 text-left text-sm font-medium text-amber-950 backdrop-blur-xs transition hover:-translate-y-0.5 hover:border-amber-400 hover:bg-amber-100/80 disabled:opacity-50"
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {m.follow_ups && m.follow_ups.length > 0 && (
                        <div className="mt-4 border-t border-slate-100/90 pt-4">
                          <p className="mb-2.5 text-xs font-semibold text-slate-400">推荐继续了解：</p>
                          <div className="flex flex-wrap gap-2">
                            {m.follow_ups.map((fu) => (
                              <button
                                key={fu}
                                type="button"
                                disabled={isStreaming}
                                onClick={() => onSendMessage(fu)}
                                className={`rounded-full px-3.5 py-1.5 text-[13.5px] font-medium backdrop-blur-xs transition hover:-translate-y-0.5 hover:shadow-xs disabled:opacity-50 ${theme.softTag}`}
                              >
                                {fu}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {m.trace_id && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100/90 pt-3 text-xs text-slate-500">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="inline-flex items-center gap-1 text-emerald-700">
                              <ShieldCheck className="h-4 w-4" />
                              隐私保护与安全审核已通过
                            </span>
                            {m.citations && m.citations.length > 0 && (
                              <span>已参考 {m.citations.length} 篇权威指南</span>
                            )}
                            {m.total_latency_ms ? (
                              <span className="tabular-nums">用时 {formatDuration(m.total_latency_ms)}</span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopy(m)}
                              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200/80 bg-white/80 px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:bg-white hover:text-slate-900"
                              title="复制本条健康建议"
                            >
                              {copiedId === m.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-emerald-600" />
                                  <span className="text-emerald-700">已复制</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5" />
                                  <span>复制</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onInspectTrace(m.trace_id!)}
                              className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                                traceDrawerOpen && activeTraceId === m.trace_id
                                  ? theme.primaryBtn
                                  : "bg-slate-100/90 text-slate-700 hover:bg-slate-200/80"
                              }`}
                            >
                              <Info className="h-3.5 w-3.5" />
                              {traceDrawerOpen && activeTraceId === m.trace_id
                                ? "正在查看"
                                : capabilities.defaultTraceMode === "technical"
                                ? "查看技术溯源"
                                : "查看分析依据"}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {m.role === "user" && (
                  <div className="mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-white/80 bg-white/80 text-slate-700 shadow-xs backdrop-blur-sm">
                    <UserIcon className="h-5 w-5" />
                  </div>
                )}
              </div>
            );
          })}

          {/* Real-Time Multi-Step Agent Execution Card (Waiting for first token) */}
          {isStreaming && !hasStreamedContent && (
            <div className="animate-fade-slide-up flex items-start gap-3.5">
              <div className={`mt-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl text-white ${theme.logoBg}`}>
                <Bot className="h-5 w-5 animate-pulse" />
              </div>
              <div className="card-soft w-full max-w-xl rounded-3xl p-5">
                <div className="flex items-center gap-2.5 text-sm font-semibold text-slate-800">
                  <span className="relative flex h-2.5 w-2.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-teal-400 opacity-75" />
                    <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-teal-600" />
                  </span>
                  <span>{liveStageLabel || "正在为您查阅健康资料并整理建议..."}</span>
                </div>

                {liveSteps.length > 0 && (
                  <div className="mt-4 space-y-2.5">
                    {liveSteps.map((step) => {
                      const isDone = step.status === "done";
                      const isActive = step.status === "active";
                      return (
                        <div
                          key={step.key}
                          className={`flex items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-xs transition-all duration-300 ${
                            isDone
                              ? "bg-emerald-50/75 text-emerald-900 ring-1 ring-emerald-200/70"
                              : isActive
                              ? "bg-white/90 text-slate-900 shadow-xs ring-1 ring-teal-300/80"
                              : "bg-slate-50/60 text-slate-400"
                          }`}
                        >
                          <div className="flex items-center gap-2.5">
                            {isDone ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                            ) : isActive ? (
                              <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-teal-500 border-t-transparent" />
                            ) : (
                              <span className="h-2.5 w-2.5 shrink-0 rounded-full bg-slate-300" />
                            )}
                            <span className="font-semibold">{step.label}</span>
                          </div>
                          {step.detail && (
                            <span className="truncate text-xs opacity-80">{step.detail}</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>

      {/* Floating Scroll-to-Bottom Pill */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="animate-fade-slide-up absolute bottom-32 left-1/2 z-10 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full border border-white/90 bg-white/85 px-4 py-2 text-xs font-semibold text-slate-700 shadow-lg shadow-slate-900/10 backdrop-blur-xl transition hover:-translate-y-0.5 hover:bg-white"
        >
          <ChevronDown className="h-4 w-4 text-teal-600" />
          回到底部
        </button>
      )}

      {/* Floating Auto-Grow Frosted Glass Composer */}
      <div className="shrink-0 px-6 pb-5 pt-2">
        <form
          onSubmit={handleSubmit}
          className="mx-auto max-w-4xl rounded-3xl border border-white/90 bg-white/85 p-3 shadow-lg shadow-slate-900/6 ring-1 ring-slate-200/70 backdrop-blur-xl transition focus-within:ring-2 focus-within:ring-teal-500/25"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              capabilities.promptPersona === "clinician"
                ? `针对 ${patient.name} 输入临床随访或用药核查问题...`
                : capabilities.promptPersona === "admin_sandbox"
                ? `输入沙箱测试用例以验证脱敏、工具编排与安全护栏...`
                : `请输入您想咨询的健康问题，例如“帮我看看近期血压趋势”...`
            }
            disabled={isStreaming}
            className="clinical-scroll max-h-40 min-h-[44px] w-full resize-none bg-transparent px-3 py-2 text-[15px] leading-6 text-slate-900 outline-none placeholder:text-slate-400 disabled:opacity-60"
          />

          <div className="mt-1 flex items-center justify-between gap-3 border-t border-slate-100/80 px-2 pt-2.5">
            <span className="text-xs text-slate-400">Enter 发送 · Shift + Enter 换行</span>

            <div className="flex items-center gap-2">
              {input.trim().length > 0 && !isStreaming && (
                <button
                  type="button"
                  onClick={() => setInput("")}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
                  title="清空输入"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                className={`inline-flex shrink-0 items-center gap-2 rounded-2xl px-5 py-2 text-sm font-semibold transition disabled:cursor-not-allowed disabled:opacity-45 ${theme.primaryBtn}`}
              >
                <Send className="h-4 w-4" />
                发送
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

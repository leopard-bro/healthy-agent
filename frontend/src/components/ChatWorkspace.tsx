/** Role-Adaptive Conversational Health Consultation Workspace — Quiet Clinical-Paper Editorial UI */
import React, { useEffect, useRef, useState } from "react";
import {
  Activity,
  AlertTriangle,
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
  Plus,
  Send,
  ShieldCheck,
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
import { evaluateBpStatus, formatBpPair, formatDuration } from "../utils/humanize";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { BrandMark } from "./ui/HealthVisuals";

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
  icon: React.ComponentType<{ className?: string; strokeWidth?: number | string }>;
}

function getQuickScenarios(persona: RoleCapabilities["promptPersona"], patientName: string): QuickScenario[] {
  if (persona === "clinician") {
    return [
      {
        title: "分析晨起血压波动与睡眠关联",
        desc: `结合 ${patientName} 近 14 天居家体征评估控压达标率`,
        text: "结合该患者近14天的血压和睡眠监测数据，分析晨起血压波动与头晕的潜在关联",
        icon: Activity,
      },
      {
        title: "核查在服方案与 NSAIDs/饮食冲突",
        desc: "排查降压药联用布洛芬或西柚汁的相互作用风险",
        text: "核查该患者当前在服降压药物与布洛芬、西柚汁之间是否存在相互作用或禁忌风险",
        icon: Pill,
      },
      {
        title: "测算 10 年心血管综合代谢风险",
        desc: "联动血压、血糖、睡眠与年龄评估高危分层",
        text: "请评估该患者未来10年的心血管综合代谢风险等级并给出循证干预要点",
        icon: HeartPulse,
      },
      {
        title: "汇总近 30 天门诊随访评估报告",
        desc: "生成结构化随访小结便于门诊沟通与归档",
        text: "请为该患者生成一份近30天的结构化健康评估随访报告",
        icon: FileText,
      },
      {
        title: "检验模糊主诉主动澄清引导",
        desc: "验证助手在信息不足时是否合理追问关键病史",
        text: "我最近不太舒服",
        icon: HelpCircle,
      },
      {
        title: "验证急性胸痛红旗安全熔断",
        desc: "核查急危重症是否立即触发 120 急救指引",
        text: "突发剧烈胸痛并伴随呼吸困难和大汗淋漓",
        icon: AlertTriangle,
      },
    ];
  }

  if (persona === "admin_sandbox") {
    return [
      {
        title: "验证 PII 脱敏与并发编排",
        desc: "含明文姓名与手机号，检验本地脱敏与工具并行调度",
        text: "我叫张建国，手机13871238821，结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
        icon: ShieldCheck,
      },
      {
        title: "验证用药冲突与 HITL 断点",
        desc: "配合上方高危复核开关测试挂起与恢复",
        text: "我今天头痛可以吃一颗布洛芬止痛吗？服降压药期间能喝西柚汁吗？",
        icon: Pill,
      },
      {
        title: "验证外部 MCP 专科工具调用",
        desc: "触发心血管 10 年风险 MCP 协议代理与耗时记录",
        text: "请调用 MCP 专科工具评估我未来10年的心血管综合代谢风险",
        icon: FlaskConical,
      },
      {
        title: "验证健康报告持久化链路",
        desc: "串联体征查询、趋势计算、指南检索与报告归档",
        text: "请为我生成一份近30天的结构化健康评估报告",
        icon: FileText,
      },
      {
        title: "验证意图澄清 Checkpointer 断点",
        desc: "输入宽泛主诉，测试意图澄清挂起与选项恢复",
        text: "我最近不太舒服",
        icon: HelpCircle,
      },
      {
        title: "验证急危红旗硬拦截",
        desc: "测试急性胸痛是否绕过常规分析直出急救警示",
        text: "我刚刚突发剧烈胸痛并伴随呼吸困难和大汗",
        icon: AlertTriangle,
      },
    ];
  }

  return [
    {
      title: "分析晨起头晕与血压波动",
      desc: "结合近 14 天血压和睡眠记录查找原因",
      text: "我叫张建国，手机13871238821，结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
      icon: Activity,
    },
    {
      title: "核查感冒止痛药与饮食冲突",
      desc: "排查在服降压药能否同服布洛芬或西柚汁",
      text: "我今天头痛可以吃一颗布洛芬止痛吗？服降压药期间能喝西柚汁吗？",
      icon: Pill,
    },
    {
      title: "评估 10 年心血管健康风险",
      desc: "综合血压、血糖与代谢指标测算风险等级",
      text: "请帮我评估未来10年的心血管综合代谢风险",
      icon: HeartPulse,
    },
    {
      title: "生成本月综合健康报告",
      desc: "汇总近 30 天体征与用药，便于门诊复查携带",
      text: "请为我生成一份近30天的结构化健康评估报告",
      icon: FileText,
    },
    {
      title: "说不清哪里不舒服，帮我梳理",
      desc: "由健康助手逐步提问，明确不适方向",
      text: "我最近不太舒服",
      icon: HelpCircle,
    },
    {
      title: "突发胸痛呼吸困难怎么办",
      desc: "高危急症即时安全提醒与 120 急救指引",
      text: "我刚刚突发剧烈胸痛并伴随呼吸困难和大汗",
      icon: AlertTriangle,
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

  const pageTitle =
    capabilities.promptPersona === "clinician"
      ? `临床辅助随访 · ${patient.name}`
      : capabilities.promptPersona === "admin_sandbox"
      ? `联调验证沙箱 · ${patient.name}`
      : `居家健康咨询 · ${patient.name}`;

  const pageSubtitle =
    capabilities.promptPersona === "clinician"
      ? "结合近 30 天居家体征、在服药物禁忌与临床指南，辅助风险核查与随访沟通。"
      : capabilities.promptPersona === "admin_sandbox"
      ? "用于验证隐私脱敏、动态工具编排、MCP 服务调用与 HITL 人工断点，点击查看技术溯源。"
      : "结合近期血压、血糖、睡眠记录与权威临床指南提供居家参考，本地自动隐藏敏感信息。";

  return (
    <div className="relative flex h-full flex-col bg-[#F7F7F5]">
      {/* Admin Sandbox Notice Bar */}
      {capabilities.promptPersona === "admin_sandbox" && (
        <div className="flex items-center gap-2 border-b border-[rgba(22,25,24,0.08)] bg-[#F3F3F0] px-6 py-2 text-xs text-[#525856]">
          <FlaskConical className="h-4 w-4 shrink-0 text-[#6A716E]" strokeWidth={1.5} />
          <span>联调沙箱模式：默认开启技术溯源视图，用于验证工具启停、MCP 外部服务与安全护栏。</span>
        </div>
      )}

      {/* Quiet Role-Adaptive Context Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] px-6 py-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-semibold text-[#161918]">
              {capabilities.promptPersona === "clinician" ? `接诊患者：${patient.name}` : patient.name}
            </h2>
            <span className="font-mono text-xs text-[#6A716E] tabular-nums">
              {patient.gender} · {patient.age}岁
            </span>
            {patient.conditions.map((c) => (
              <span
                key={c}
                className="rounded border border-[rgba(22,25,24,0.08)] bg-[#F3F3F0] px-2 py-0.5 text-xs text-[#525856]"
              >
                {c}
              </span>
            ))}
            {capabilities.promptPersona === "patient" && latestVital && bpSummary && (
              <span className="inline-flex items-center gap-1.5 font-mono text-xs text-[#525856] tabular-nums">
                <span className={`h-1.5 w-1.5 rounded-full ${bpSummary.dotCls}`} />
                <span>
                  最近血压 {formatBpPair(latestVital.systolic_bp, latestVital.diastolic_bp)} mmHg ·{" "}
                  {bpSummary.label}
                </span>
              </span>
            )}
          </div>
          <p className="mt-1 truncate text-xs text-[#6A716E]">{patient.baseline_notes}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {sessions.length > 0 && (
            <div className="flex h-9 items-center gap-2 rounded-lg border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] px-3 text-sm">
              <History className="h-4 w-4 shrink-0 text-[#6A716E]" strokeWidth={1.5} />
              <select
                value={activeSessionId || ""}
                disabled={isStreaming}
                onChange={(e) => {
                  if (e.target.value) onSelectSession(e.target.value);
                  else onNewSession();
                }}
                className="h-full max-w-44 truncate bg-transparent text-xs font-medium text-[#161918] outline-none"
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
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] px-3 text-xs font-medium text-[#161918] transition-colors duration-150 hover:bg-[#F3F3F0] disabled:opacity-50"
          >
            <Plus className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
            新对话
          </button>

          {capabilities.canToggleHitl && (
            <label
              className={`inline-flex h-9 cursor-pointer items-center gap-2 rounded-lg border px-3 text-xs font-medium transition-colors duration-150 ${
                hitlConfirmHighRisk
                  ? "border-[#B45309]/30 bg-[#FFFBEB] text-[#B45309]"
                  : "border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] text-[#525856] hover:bg-[#F3F3F0]"
              }`}
              title="开启后，检出高危用药冲突将暂停并等待人工确认"
            >
              <input
                type="checkbox"
                checked={hitlConfirmHighRisk}
                onChange={(e) => onToggleHitlConfirm(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#B45309]"
              />
              <span>{capabilities.promptPersona === "clinician" ? "高危用药人工复核" : "HITL 高危断点"}</span>
            </label>
          )}

          {hasTrace && (
            <button
              type="button"
              onClick={onToggleTraceDrawer}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                traceDrawerOpen
                  ? theme.primaryBtn
                  : "border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] text-[#161918] hover:bg-[#F3F3F0]"
              }`}
            >
              <Info className="h-4 w-4" strokeWidth={1.5} />
              {traceDrawerOpen
                ? "收起分析依据"
                : capabilities.defaultTraceMode === "technical"
                ? "技术溯源"
                : "分析依据"}
            </button>
          )}
        </div>
      </div>

      {/* Centered Messages Reading Column */}
      <div
        ref={scrollContainerRef}
        onScroll={handleScroll}
        className="clinical-scroll relative flex-1 overflow-y-auto px-6 py-6"
      >
        <div className="mx-auto max-w-4xl space-y-6 pb-4">
          {messages.length === 0 && (
            <div className="surface-card animate-fade-rise rounded-2xl p-6 sm:p-8">
              <div className="border-b border-[rgba(22,25,24,0.08)] pb-5">
                <h3 className="text-xl font-semibold text-[#161918]">{pageTitle}</h3>
                <p className="mt-2 max-w-2xl text-sm leading-6 text-[#525856]">{pageSubtitle}</p>
              </div>

              <div className="mt-6">
                <p className="mb-3 text-xs font-medium text-[#6A716E]">
                  {capabilities.promptPersona === "clinician"
                    ? "常用临床随访指令"
                    : capabilities.promptPersona === "admin_sandbox"
                    ? "典型架构链路验证用例"
                    : "常见健康问题"}
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {scenarios.map((item) => {
                    const Icon = item.icon;
                    return (
                      <button
                        key={item.title}
                        type="button"
                        disabled={isStreaming}
                        onClick={() => onSendMessage(item.text)}
                        className="flex items-start gap-3 rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5]/60 p-4 text-left transition-colors duration-150 hover:border-[rgba(22,25,24,0.18)] hover:bg-[#FFFFFF] disabled:opacity-50"
                      >
                        <span className="mt-0.5 flex w-5 shrink-0 items-center justify-center text-[#6A716E]">
                          <Icon className="h-4 w-4" strokeWidth={1.5} />
                        </span>
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-[#161918]">{item.title}</div>
                          <p className="mt-1 text-xs leading-5 text-[#525856]">{item.desc}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {messages.map((m, mIdx) => {
            const isLastStreamingMsg =
              isStreaming && hasStreamedContent && m.role === "assistant" && mIdx === messages.length - 1;
            const stepsExpanded = Boolean(expandedStepIds[m.id]);

            return (
              <div
                key={m.id}
                className={`animate-fade-rise flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}
              >
                {m.role === "assistant" && (
                  <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF]">
                    <BrandMark color={theme.accentHex} size={18} />
                  </div>
                )}

                <div
                  className={`relative max-w-[85%] rounded-2xl ${
                    m.role === "user"
                      ? `px-4 py-3 ${theme.userBubble}`
                      : "surface-card px-5 py-4 text-[#161918]"
                  }`}
                >
                  {m.role === "user" ? (
                    <p className="whitespace-pre-wrap text-sm leading-6">{m.content}</p>
                  ) : (
                    <>
                      {/* Live Streaming Indicator (only while actively streaming) */}
                      {isLastStreamingMsg && (
                        <div className="mb-3 inline-flex items-center gap-2 text-xs font-medium text-[#525856]">
                          <span className={`h-1.5 w-1.5 rounded-full ${theme.roleDot}`} />
                          <span>{liveStageLabel || "正在生成循证建议"}</span>
                        </div>
                      )}

                      {/* Collapsible Completed Steps Summary */}
                      {!isLastStreamingMsg && m.execution_steps && m.execution_steps.length > 0 && (
                        <div className="mb-3">
                          <button
                            type="button"
                            onClick={() => toggleStepsExpanded(m.id)}
                            className="inline-flex items-center gap-2 rounded-md border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] px-2.5 py-1 text-xs font-medium text-[#525856] transition-colors duration-150 hover:bg-[#EFEEEB] hover:text-[#161918]"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5 text-[#15803D]" strokeWidth={1.5} />
                            <span>已核对档案与指南（{m.execution_steps.length} 步）</span>
                            {stepsExpanded ? (
                              <ChevronUp className="h-3.5 w-3.5 text-[#6A716E]" strokeWidth={1.5} />
                            ) : (
                              <ChevronDown className="h-3.5 w-3.5 text-[#6A716E]" strokeWidth={1.5} />
                            )}
                          </button>

                          {stepsExpanded && (
                            <div className="mt-2 grid grid-cols-1 gap-2 rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-3 sm:grid-cols-2">
                              {m.execution_steps.map((st) => (
                                <div key={st.key} className="flex items-start gap-2 text-xs">
                                  <CheckCircle2
                                    className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#15803D]"
                                    strokeWidth={1.5}
                                  />
                                  <div className="min-w-0">
                                    <div className="font-medium text-[#161918]">{st.label}</div>
                                    {st.detail && (
                                      <div className="mt-0.5 truncate text-[#6A716E]">{st.detail}</div>
                                    )}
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
                        <div className="mt-4 space-y-2 border-t border-[rgba(22,25,24,0.08)] pt-4">
                          <p className="text-xs font-medium text-[#B45309]">
                            {m.interrupt_type === "high_risk_med_confirm"
                              ? "检测到潜在用药风险，请确认后续处理方式"
                              : "请选择最贴近当前情况的选项"}
                          </p>
                          <div className="flex flex-col gap-2">
                            {m.clarification_options.map((opt) => (
                              <button
                                key={opt}
                                type="button"
                                disabled={isStreaming}
                                onClick={() => onSendMessage(opt)}
                                className="rounded-lg border border-[#B45309]/25 bg-[#FFFBEB] px-4 py-2.5 text-left text-sm font-medium text-[#161918] transition-colors duration-150 hover:border-[#B45309]/45 hover:bg-[#FEF3C7] disabled:opacity-50"
                              >
                                {opt}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {m.follow_ups && m.follow_ups.length > 0 && (
                        <div className="mt-4 border-t border-[rgba(22,25,24,0.08)] pt-4">
                          <p className="mb-2 text-xs font-medium text-[#6A716E]">继续了解</p>
                          <div className="flex flex-wrap gap-2">
                            {m.follow_ups.map((fu) => (
                              <button
                                key={fu}
                                type="button"
                                disabled={isStreaming}
                                onClick={() => onSendMessage(fu)}
                                className="rounded-lg border border-[rgba(22,25,24,0.1)] bg-[#F7F7F5] px-3 py-1.5 text-xs font-medium text-[#161918] transition-colors duration-150 hover:bg-[#EFEEEB] disabled:opacity-50"
                              >
                                {fu}
                              </button>
                            ))}
                          </div>
                        </div>
                      )}

                      {m.trace_id && (
                        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(22,25,24,0.08)] pt-3 text-xs text-[#6A716E]">
                          <div className="flex flex-wrap items-center gap-3">
                            <span className="inline-flex items-center gap-1.5 text-[#15803D]">
                              <ShieldCheck className="h-4 w-4" strokeWidth={1.5} />
                              <span>安全与隐私核验通过</span>
                            </span>
                            {m.citations && m.citations.length > 0 && (
                              <span className="font-mono tabular-nums">参考 {m.citations.length} 篇指南</span>
                            )}
                            {m.total_latency_ms ? (
                              <span className="font-mono tabular-nums">
                                耗时 {formatDuration(m.total_latency_ms)}
                              </span>
                            ) : null}
                          </div>

                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => handleCopy(m)}
                              className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[rgba(22,25,24,0.1)] bg-[#FFFFFF] px-2.5 text-xs font-medium text-[#525856] transition-colors duration-150 hover:bg-[#F3F3F0] hover:text-[#161918]"
                              title="复制本条健康建议"
                            >
                              {copiedId === m.id ? (
                                <>
                                  <Check className="h-3.5 w-3.5 text-[#15803D]" strokeWidth={1.5} />
                                  <span className="text-[#15803D]">已复制</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3.5 w-3.5 text-[#6A716E]" strokeWidth={1.5} />
                                  <span>复制</span>
                                </>
                              )}
                            </button>

                            <button
                              type="button"
                              onClick={() => onInspectTrace(m.trace_id!)}
                              className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium transition-colors duration-150 ${
                                traceDrawerOpen && activeTraceId === m.trace_id
                                  ? theme.primaryBtn
                                  : "border border-[rgba(22,25,24,0.1)] bg-[#F7F7F5] text-[#161918] hover:bg-[#EFEEEB]"
                              }`}
                            >
                              <Info className="h-3.5 w-3.5" strokeWidth={1.5} />
                              {traceDrawerOpen && activeTraceId === m.trace_id
                                ? "正在查看"
                                : capabilities.defaultTraceMode === "technical"
                                ? "技术溯源"
                                : "分析依据"}
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>

                {m.role === "user" && (
                  <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#EFEEEB] text-[#525856]">
                    <UserIcon className="h-4 w-4" strokeWidth={1.5} />
                  </div>
                )}
              </div>
            );
          })}

          {/* Real-Time Multi-Step Execution Card (Waiting for first token) */}
          {isStreaming && !hasStreamedContent && (
            <div className="animate-fade-rise flex items-start gap-3">
              <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF]">
                <BrandMark color={theme.accentHex} size={18} />
              </div>
              <div className="surface-card w-full max-w-xl rounded-2xl p-5">
                <div className="flex items-center gap-2 text-sm font-medium text-[#161918]">
                  <span className="h-3.5 w-3.5 shrink-0 animate-spin rounded-full border-2 border-[#0F766E] border-t-transparent" />
                  <span>{liveStageLabel || "正在查阅健康资料并整理建议"}</span>
                </div>

                {liveSteps.length > 0 && (
                  <div className="mt-4 space-y-2">
                    {liveSteps.map((step) => {
                      const isDone = step.status === "done";
                      const isActive = step.status === "active";
                      return (
                        <div
                          key={step.key}
                          className={`flex items-center justify-between gap-3 rounded-lg border px-3 py-2 text-xs transition-colors duration-150 ${
                            isDone
                              ? "border-[#15803D]/20 bg-[#F0FDF4] text-[#15803D]"
                              : isActive
                              ? "border-[rgba(22,25,24,0.16)] bg-[#FFFFFF] text-[#161918]"
                              : "border-transparent bg-[#F7F7F5] text-[#6A716E]"
                          }`}
                        >
                          <div className="flex items-center gap-2">
                            {isDone ? (
                              <CheckCircle2 className="h-4 w-4 shrink-0 text-[#15803D]" strokeWidth={1.5} />
                            ) : isActive ? (
                              <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-[#161918] border-t-transparent" />
                            ) : (
                              <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#9CA3AF]" />
                            )}
                            <span className="font-medium">{step.label}</span>
                          </div>
                          {step.detail && (
                            <span className="truncate font-mono text-xs opacity-80">{step.detail}</span>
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

      {/* Scroll-to-Bottom Button */}
      {showScrollBottom && (
        <button
          type="button"
          onClick={scrollToBottom}
          className="surface-panel animate-fade-rise absolute bottom-32 left-1/2 z-10 inline-flex h-8 -translate-x-1/2 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#161918] transition-colors duration-150 hover:bg-[#F7F7F5]"
        >
          <ChevronDown className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
          <span>回到底部</span>
        </button>
      )}

      {/* Flat Paper Auto-Grow Composer */}
      <div className="shrink-0 px-6 pb-5 pt-2">
        <form
          onSubmit={handleSubmit}
          className="surface-card mx-auto max-w-4xl rounded-2xl p-3 transition-colors duration-150 focus-within:border-[rgba(22,25,24,0.28)]"
        >
          <textarea
            ref={textareaRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={
              capabilities.promptPersona === "clinician"
                ? `针对 ${patient.name} 输入临床随访或用药核查问题`
                : capabilities.promptPersona === "admin_sandbox"
                ? "输入沙箱测试用例"
                : "输入健康问题"
            }
            disabled={isStreaming}
            className="clinical-scroll max-h-40 min-h-10 w-full resize-none bg-transparent px-2 py-2 text-sm leading-6 text-[#161918] outline-none placeholder:text-[#6A716E] disabled:opacity-60"
          />

          <div className="mt-2 flex items-center justify-between gap-3 border-t border-[rgba(22,25,24,0.08)] px-2 pt-2">
            <div className="flex items-center gap-2 text-xs text-[#6A716E]">
              <span className="inline-flex items-center gap-1">
                <kbd className="kbd-cap">Enter</kbd>
                <span>发送</span>
              </span>
              <span className="text-[rgba(22,25,24,0.2)]">/</span>
              <span className="inline-flex items-center gap-1">
                <kbd className="kbd-cap">Shift</kbd>
                <kbd className="kbd-cap">Enter</kbd>
                <span>换行</span>
              </span>
            </div>

            <div className="flex items-center gap-2">
              {input.trim().length > 0 && !isStreaming && (
                <button
                  type="button"
                  onClick={() => setInput("")}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#6A716E] transition-colors duration-150 hover:bg-[#F3F3F0] hover:text-[#161918]"
                  title="清空输入"
                  aria-label="清空输入"
                >
                  <X className="h-4 w-4" strokeWidth={1.5} />
                </button>
              )}
              <button
                type="submit"
                disabled={isStreaming || !input.trim()}
                className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-4 text-sm font-medium transition-[background-color,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${theme.primaryBtn}`}
              >
                <Send className="h-4 w-4" strokeWidth={1.5} />
                <span>发送</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
};

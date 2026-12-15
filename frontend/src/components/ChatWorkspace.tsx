/** Component C01: Conversational Health Consultation & Clarification Workspace (UC_02 / UC_05) */
import React, { useEffect, useRef, useState } from "react";
import { Bot, Eye, History, PauseCircle, PlusCircle, Send, ShieldAlert, Sparkles, User as UserIcon } from "lucide-react";
import type { ChatMessageItem, ChatSessionItem, PatientSummary } from "../services/types";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface Props {
  patient: PatientSummary;
  messages: ChatMessageItem[];
  sessions: ChatSessionItem[];
  activeSessionId: string | null;
  isStreaming: boolean;
  activeTraceId: string | null;
  hitlConfirmHighRisk: boolean;
  onToggleHitlConfirm: (enabled: boolean) => void;
  onSelectSession: (sessionId: string) => void;
  onNewSession: () => void;
  onSendMessage: (msg: string) => void;
  onInspectTrace: (traceId: string) => void;
}

const QUICK_PROMPTS = [
  {
    tag: "多步并行 + PII 脱敏演示",
    text: "我叫张建国，手机13871238821，结合我近14天的血压和睡眠数据，分析最近早晨头晕的原因",
  },
  {
    tag: "模糊意图主动追问澄清",
    text: "我最近不太舒服",
  },
  {
    tag: "用药相互作用核查",
    text: "我今天头痛可以吃一颗布洛芬止痛吗？服降压药期间能喝西柚汁吗？",
  },
  {
    tag: "MCP 协议专科风险评估",
    text: "请调用 MCP 专科工具评估我未来10年的心血管综合代谢风险",
  },
  {
    tag: "一键多工具健康报告",
    text: "请为我生成一份近30天的结构化健康评估报告",
  },
  {
    tag: "急危红旗安全熔断",
    text: "我刚刚突发剧烈胸痛并伴随呼吸困难和大汗",
  },
];

export const ChatWorkspace: React.FC<Props> = ({
  patient,
  messages,
  sessions,
  activeSessionId,
  isStreaming,
  activeTraceId,
  hitlConfirmHighRisk,
  onToggleHitlConfirm,
  onSelectSession,
  onNewSession,
  onSendMessage,
  onInspectTrace,
}) => {
  const [input, setInput] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isStreaming]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || isStreaming) return;
    setInput("");
    onSendMessage(trimmed);
  };

  return (
    <div className="flex h-full flex-col bg-slate-50/60">
      {/* Patient Context Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-5 py-3">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-bold text-[#1B365D]">
              健康咨询工作台 — {patient.name}（{patient.gender} · {patient.age}岁）
            </h2>
            {patient.conditions.map((c) => (
              <span
                key={c}
                className="rounded-full bg-teal-50 px-2 py-0.5 text-[11px] font-semibold text-teal-800 ring-1 ring-teal-200"
              >
                {c}
              </span>
            ))}
          </div>
          <p className="mt-0.5 text-xs text-slate-500">{patient.baseline_notes}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {sessions.length > 0 && (
            <div className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px]">
              <History className="h-3.5 w-3.5 text-slate-500" />
              <select
                value={activeSessionId || ""}
                disabled={isStreaming}
                onChange={(e) => {
                  if (e.target.value) onSelectSession(e.target.value);
                  else onNewSession();
                }}
                className="max-w-[180px] bg-transparent font-medium text-slate-700 outline-none"
                title="切换历史持久化会话（支持恢复 HITL 断点）"
              >
                <option value="">当前新会话</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.is_interrupted ? "⏸[断点] " : ""}
                    {s.title} ({s.message_count}条)
                  </option>
                ))}
              </select>
            </div>
          )}
          <button
            type="button"
            disabled={isStreaming}
            onClick={onNewSession}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50"
          >
            <PlusCircle className="h-3.5 w-3.5 text-teal-700" />
            新会话
          </button>
          <label
            className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition ${
              hitlConfirmHighRisk
                ? "border-amber-300 bg-amber-50 text-amber-900"
                : "border-slate-200 bg-slate-50 text-slate-600 hover:bg-slate-100"
            }`}
            title="开启后，当检出高危用药冲突时 LangGraph 将通过 interrupt() 挂起 Checkpoint 等待人工确认"
          >
            <input
              type="checkbox"
              checked={hitlConfirmHighRisk}
              onChange={(e) => onToggleHitlConfirm(e.target.checked)}
              className="h-3.5 w-3.5 accent-amber-600"
            />
            <ShieldAlert className="h-3.5 w-3.5 text-amber-600" />
            <span>高危用药 HITL 断点</span>
          </label>
        </div>
      </div>

      {/* Messages Area */}
      <div className="clinical-scroll flex-1 space-y-4 overflow-y-auto px-5 py-4">
        {messages.length === 0 && (
          <div className="mx-auto mt-6 max-w-2xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <div className="flex items-center gap-2.5 text-[#1B365D]">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-bold">欢迎使用 openCHA-CN 对话式健康智能体</h3>
                <p className="text-xs text-slate-500">
                  对标国家标准 GB/Z 242—2026 · 支持隐私脱敏、DAG 并行工具调用与全过程可解释溯源
                </p>
              </div>
            </div>

            <p className="mt-4 text-xs font-semibold text-slate-600">点击下方典型场景快捷体验核心架构能力：</p>
            <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
              {QUICK_PROMPTS.map((qp) => (
                <button
                  key={qp.tag}
                  type="button"
                  disabled={isStreaming}
                  onClick={() => onSendMessage(qp.text)}
                  className="group rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-left transition hover:border-teal-400 hover:bg-teal-50/40"
                >
                  <span className="inline-block rounded bg-[#1B365D]/10 px-1.5 py-0.5 text-[10px] font-bold text-[#1B365D] group-hover:bg-teal-700 group-hover:text-white">
                    {qp.tag}
                  </span>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{qp.text}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((m) => (
          <div key={m.id} className={`flex gap-3 ${m.role === "user" ? "justify-end" : "justify-start"}`}>
            {m.role === "assistant" && (
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#1B365D] text-white shadow-sm">
                <Bot className="h-4 w-4" />
              </div>
            )}

            <div
              className={`max-w-[85%] rounded-2xl px-4 py-3 shadow-sm ${
                m.role === "user"
                  ? "bg-[#1B365D] text-white"
                  : "border border-slate-200 bg-white text-slate-800"
              }`}
            >
              {m.role === "user" ? (
                <p className="text-[13.5px] leading-relaxed whitespace-pre-wrap">{m.content}</p>
              ) : (
                <>
                  <MarkdownRenderer content={m.content} />

                  {/* Clarification & HITL Interrupt Options Cards (GB/Z 242 6.2.2 + LangGraph interrupt()) */}
                  {m.clarification_options && m.clarification_options.length > 0 && (
                    <div className="mt-3 space-y-1.5 border-t border-amber-100 pt-2.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <PauseCircle className="h-3.5 w-3.5 text-amber-700" />
                        <p className="text-[11px] font-bold text-amber-800">
                          {m.interrupt_type === "high_risk_med_confirm"
                            ? "LangGraph interrupt() 高危用药断点已挂起 · 点击选项原地恢复图执行："
                            : "LangGraph interrupt() 意图澄清断点已挂起 · 点击选项恢复执行："}
                        </p>
                      </div>
                      <div className="flex flex-col gap-1.5">
                        {m.clarification_options.map((opt) => (
                          <button
                            key={opt}
                            type="button"
                            disabled={isStreaming}
                            onClick={() => onSendMessage(opt)}
                            className="rounded-lg border border-amber-200 bg-amber-50/60 px-3 py-2 text-left text-xs font-medium text-amber-950 transition hover:border-amber-400 hover:bg-amber-100/70"
                          >
                            → {opt}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Follow-up Suggestions */}
                  {m.follow_ups && m.follow_ups.length > 0 && (
                    <div className="mt-3 border-t border-slate-100 pt-2.5">
                      <p className="mb-1.5 text-[11px] font-semibold text-slate-500">推荐后续随访提问：</p>
                      <div className="flex flex-wrap gap-1.5">
                        {m.follow_ups.map((fu) => (
                          <button
                            key={fu}
                            type="button"
                            disabled={isStreaming}
                            onClick={() => onSendMessage(fu)}
                            className="rounded-full border border-teal-200 bg-teal-50/50 px-2.5 py-1 text-[11px] text-teal-900 transition hover:bg-teal-100"
                          >
                            {fu}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Explainability Trace Trigger Footer */}
                  {m.trace_id && (
                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px]">
                      <div className="flex items-center gap-2 text-slate-400">
                        {m.total_latency_ms ? <span>总耗时 {m.total_latency_ms}ms</span> : null}
                        {m.citations && m.citations.length > 0 && (
                          <span className="font-mono text-teal-700">依据：{m.citations.join(", ")}</span>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => onInspectTrace(m.trace_id!)}
                        className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 font-semibold transition ${
                          activeTraceId === m.trace_id
                            ? "bg-teal-700 text-white"
                            : "bg-slate-100 text-[#1B365D] hover:bg-slate-200"
                        }`}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        {activeTraceId === m.trace_id ? "正在右侧查看溯源" : "查看推理与工具链"}
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>

            {m.role === "user" && (
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-teal-700 text-white">
                <UserIcon className="h-4 w-4" />
              </div>
            )}
          </div>
        ))}

        {isStreaming && (
          <div className="flex items-center gap-2.5 text-xs text-teal-800">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#1B365D] text-white">
              <Bot className="h-4 w-4 animate-pulse" />
            </div>
            <div className="rounded-xl border border-teal-200 bg-white px-4 py-2.5 shadow-sm">
              协调器正在执行感知循环与并发工具调度，右侧可实时查看各步骤轨迹...
            </div>
          </div>
        )}
        <div ref={endRef} />
      </div>

      {/* Input Composer */}
      <form onSubmit={handleSubmit} className="border-t border-slate-200 bg-white p-3.5">
        <div className="flex items-center gap-2">
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={`向 openCHA-CN 咨询 ${patient.name} 的体征趋势、用药安全或生成健康报告...`}
            disabled={isStreaming}
            className="flex-1 rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 outline-none transition focus:border-teal-600 focus:bg-white focus:ring-2 focus:ring-teal-500/20"
          />
          <button
            type="submit"
            disabled={isStreaming || !input.trim()}
            className="inline-flex items-center gap-1.5 rounded-xl bg-[#1B365D] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#142947] disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            发送
          </button>
        </div>
      </form>
    </div>
  );
};

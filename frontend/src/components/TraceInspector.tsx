/** Slide-Out Analysis Basis & Technical Trace Drawer — Role-Gated Dual-View Progressive Disclosure */
import React, { useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  BookOpen,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  Lock,
  ShieldCheck,
  Sparkles,
  Wrench,
  X,
} from "lucide-react";
import type { ExecutionTraceDetail } from "../services/types";
import {
  formatDuration,
  formatEngineLabel,
  formatIntentLabel,
  formatPiiEntityName,
  formatToolFriendlyName,
} from "../utils/humanize";

const SPAN_BAR_COLORS: Record<string, string> = {
  pii_guard: "bg-rose-500",
  intent_clarifier: "bg-teal-600",
  plan_dag: "bg-indigo-500",
  stage1_parallel_tools: "bg-blue-600",
  stage2_dependent_tools: "bg-purple-600",
  synthesize_llm: "bg-emerald-600",
  reflection_guardrail: "bg-slate-600",
  hitl_interrupt: "bg-amber-500",
};

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  success: { label: "已完成", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  degraded: { label: "已降级", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  disabled: { label: "未启用", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
  error: { label: "异常", cls: "bg-rose-50 text-rose-700 ring-rose-200" },
};

interface Props {
  trace: ExecutionTraceDetail | null;
  liveStageLabel: string | null;
  isStreaming: boolean;
  canViewTechnical: boolean;
  defaultMode: "friendly" | "technical";
  onClose: () => void;
}

export const TraceInspector: React.FC<Props> = ({
  trace,
  liveStageLabel,
  isStreaming,
  canViewTechnical,
  defaultMode,
  onClose,
}) => {
  const [viewMode, setViewMode] = useState<"friendly" | "technical">(
    canViewTechnical ? defaultMode : "friendly"
  );

  useEffect(() => {
    setViewMode(canViewTechnical ? defaultMode : "friendly");
  }, [canViewTechnical, defaultMode]);

  const effectiveMode = canViewTechnical ? viewMode : "friendly";

  return (
    <aside className="flex h-full flex-col bg-white/88 backdrop-blur-2xl">
      {/* Drawer Header */}
      <div className="border-b border-slate-200/70 px-5 py-4">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-50 text-teal-700">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                {canViewTechnical ? "分析依据与溯源" : "分析依据"}
              </h2>
              <p className="text-xs text-slate-500">
                {canViewTechnical
                  ? "透明呈现循证参考来源、安全核验与执行轨迹"
                  : "透明呈现本次健康建议的参考资料与隐私保护"}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl p-2 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
            aria-label="关闭分析依据"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {/* Dual-Mode Segmented Switch (only shown for Clinician & Admin) */}
        {canViewTechnical && (
          <div className="mt-3.5 grid grid-cols-2 rounded-xl bg-slate-100 p-1">
            <button
              type="button"
              onClick={() => setViewMode("friendly")}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                effectiveMode === "friendly"
                  ? "bg-white text-teal-800 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              通俗解读
            </button>
            <button
              type="button"
              onClick={() => setViewMode("technical")}
              className={`rounded-lg py-2 text-sm font-semibold transition ${
                effectiveMode === "technical"
                  ? "bg-white text-slate-900 shadow-xs"
                  : "text-slate-500 hover:text-slate-800"
              }`}
            >
              技术溯源（专业）
            </button>
          </div>
        )}
      </div>

      {isStreaming && liveStageLabel && (
        <div className="flex items-center gap-2.5 border-b border-teal-100 bg-teal-50/80 px-5 py-3 text-sm font-medium text-teal-900">
          <span className="h-2.5 w-2.5 animate-ping rounded-full bg-teal-600" />
          <span>{liveStageLabel}</span>
        </div>
      )}

      <div className="clinical-scroll flex-1 space-y-4 overflow-y-auto p-5">
        {!trace ? (
          <div className="flex h-full flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/50 p-8 text-center">
            <BookOpen className="mb-3 h-10 w-10 text-slate-300" />
            <p className="text-base font-semibold text-slate-700">暂无分析记录</p>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-500">
              发起健康咨询后，可在此查看系统查阅了哪些健康数据、参考了哪几篇临床指南以及隐私保护情况。
            </p>
          </div>
        ) : effectiveMode === "friendly" ? (
          /* ==================== FRIENDLY USER VIEW ==================== */
          <>
            <div className="rounded-2xl bg-slate-50 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-semibold text-slate-800">
                  本次咨询类型：{formatIntentLabel(trace.intent_info?.intent_type)}
                </span>
                {trace.total_latency_ms > 0 && (
                  <span className="rounded-full bg-white px-3 py-0.5 text-xs font-medium text-slate-600 ring-1 ring-slate-200/80">
                    耗时 {formatDuration(trace.total_latency_ms)}
                  </span>
                )}
              </div>
              <p className="mt-1.5 text-xs text-slate-500">分析引擎：{formatEngineLabel(trace.engine_mode)}</p>
            </div>

            <div className="rounded-2xl border border-emerald-200/80 bg-emerald-50/40 p-4">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-900">
                <Lock className="h-4 w-4 text-emerald-700" />
                <span>个人隐私已受保护</span>
              </div>
              {trace.pii_summary?.entities && trace.pii_summary.entities.length > 0 ? (
                <>
                  <p className="mt-2 text-sm leading-relaxed text-slate-700">
                    在分析前，系统已在本地自动隐藏了提问中的{" "}
                    <strong className="text-emerald-900">
                      {trace.pii_summary.masked_count ?? trace.pii_summary.entities.length} 处
                    </strong>{" "}
                    敏感身份信息，保障个人隐私安全：
                  </p>
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {trace.pii_summary.entities.map((e) => (
                      <span
                        key={e}
                        className="rounded-full bg-white px-3 py-1 text-xs font-medium text-emerald-800 ring-1 ring-emerald-200"
                      >
                        已隐藏 {formatPiiEntityName(e)}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  本次提问未包含手机号、身份证号等个人敏感身份信息，已安全进入健康分析。
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-slate-200/80 bg-white p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
                <BookOpen className="h-4 w-4 text-teal-700" />
                <span>本次参考的档案与专业依据</span>
              </div>
              {trace.tool_calls && trace.tool_calls.length > 0 ? (
                <div className="space-y-3">
                  {trace.tool_calls.map((tc, idx) => (
                    <div key={`${tc.tool_name}-${idx}`} className="rounded-xl bg-slate-50/90 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-sm font-semibold text-slate-800">
                          {formatToolFriendlyName(tc.tool_name, tc.display_name)}
                        </span>
                        <span className="shrink-0 rounded-full bg-white px-2.5 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-slate-200">
                          已完成
                        </span>
                      </div>
                      <p className="mt-1.5 text-[13.5px] leading-relaxed text-slate-600">{tc.summary}</p>
                      {tc.citations && tc.citations.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {tc.citations.map((c) => (
                            <span
                              key={c}
                              className="rounded-md bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200/80"
                            >
                              临床指南 {c}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-sm text-slate-500">本次为对话引导或安全提示，未额外调取历史体征数据。</p>
              )}
            </div>

            {trace.reflection && (
              <div className="rounded-2xl border border-slate-200/80 bg-slate-50/70 p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-bold text-slate-900">
                    <ShieldCheck className="h-4 w-4 text-teal-700" />
                    安全合规核验
                  </span>
                  {trace.reflection.passed !== false ? (
                    <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                      <CheckCircle2 className="h-3.5 w-3.5" /> 审核通过
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5" /> 已自动规范表述
                    </span>
                  )}
                </div>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">
                  系统已核查建议内容不含违规确诊或擅自停药诱导，并附带了居家健康参考提示。
                </p>
              </div>
            )}
          </>
        ) : (
          /* ==================== TECHNICAL TRACE VIEW (CLINICIAN / ADMIN) ==================== */
          <>
            <div className="rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-slate-600">Trace: {trace.trace_id}</span>
                <span className="inline-flex items-center gap-1.5 rounded-full bg-white px-2.5 py-1 font-semibold text-slate-800 ring-1 ring-slate-200">
                  <Cpu className="h-3.5 w-3.5 text-indigo-700" />
                  {formatEngineLabel(trace.engine_mode)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-3 text-slate-500">
                <span>总耗时：{trace.total_latency_ms > 0 ? `${trace.total_latency_ms} ms` : "运行中"}</span>
                {trace.reflection?.ttft_ms ? <span>首字延迟：{trace.reflection.ttft_ms} ms</span> : null}
                {trace.reflection?.planner_mode ? <span>规划模式：{trace.reflection.planner_mode}</span> : null}
              </div>
            </div>

            <div className="rounded-2xl border border-rose-200/80 bg-rose-50/30 p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-rose-950">
                  <Lock className="h-4 w-4 text-rose-700" />
                  1. 本地 PII 隐私脱敏
                </span>
                <span className="font-mono text-xs text-rose-700">
                  命中 {trace.pii_summary?.masked_count ?? 0} 处 · {trace.pii_summary?.latency_ms ?? 0} ms
                </span>
              </div>
              {trace.pii_summary?.entities && trace.pii_summary.entities.length > 0 ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {trace.pii_summary.entities.map((e) => (
                    <span
                      key={e}
                      className="rounded-md bg-rose-100 px-2 py-0.5 font-mono text-xs font-semibold text-rose-800"
                    >
                      {e}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-slate-600">未检出明文高敏字段，安全放行。</p>
              )}
              <div className="mt-2 rounded-xl bg-white p-3 font-mono text-xs leading-relaxed text-slate-700 ring-1 ring-rose-100">
                脱敏文本：{trace.pii_summary?.sanitized_preview || trace.sanitized_query}
              </div>
            </div>

            {trace.intent_info && trace.intent_info.intent_type && (
              <div className="rounded-2xl border border-teal-200/80 bg-teal-50/30 p-4">
                <div className="mb-1.5 flex items-center justify-between gap-2">
                  <span className="text-sm font-bold text-teal-950">2. 意图解析与技能路由</span>
                  <span className="rounded-full bg-teal-100 px-2.5 py-0.5 font-mono text-xs font-semibold text-teal-800">
                    {trace.intent_info.intent_type} ({Math.round((trace.intent_info.confidence ?? 0) * 100)}%)
                  </span>
                </div>
                <p className="text-xs leading-relaxed text-slate-700">{trace.intent_info.reasoning}</p>
                {trace.intent_info.skill_groups && trace.intent_info.skill_groups.length > 0 && (
                  <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                    {trace.intent_info.skill_groups.map((sg) => (
                      <span
                        key={sg}
                        className="rounded-md bg-white px-2 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200"
                      >
                        {sg}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {trace.plan_dag && trace.plan_dag.length > 0 && (
              <div className="rounded-2xl border border-indigo-200/80 bg-indigo-50/25 p-4">
                <div className="mb-2.5 flex items-center gap-1.5 text-sm font-bold text-indigo-950">
                  <GitBranch className="h-4 w-4 text-indigo-700" />
                  3. 两阶段 DAG 任务编排
                </div>
                <div className="space-y-2">
                  {trace.plan_dag.map((st) => (
                    <div key={st.stage} className="rounded-xl bg-white p-3 ring-1 ring-indigo-100">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-indigo-950">{st.label}</span>
                        <span
                          className={`shrink-0 rounded-full px-2 py-0.5 font-semibold ${
                            st.parallel ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {st.parallel ? "并发执行" : "依赖串联"}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {st.tools.map((tn) => (
                          <span
                            key={tn}
                            className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700"
                          >
                            {tn}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {trace.tool_calls && trace.tool_calls.length > 0 && (
              <div className="rounded-2xl border border-slate-200 bg-white p-4">
                <div className="mb-3 flex items-center gap-1.5 text-sm font-bold text-slate-900">
                  <Wrench className="h-4 w-4 text-slate-700" />
                  4. 工具调用与沙箱耗时明细
                </div>
                <div className="space-y-2.5">
                  {trace.tool_calls.map((tc, idx) => {
                    const st = STATUS_BADGE[tc.status] || STATUS_BADGE.success;
                    return (
                      <div key={`${tc.tool_name}-${idx}`} className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-sm font-semibold text-slate-900">{tc.display_name}</span>
                              {tc.protocol === "mcp_jsonrpc" && (
                                <span className="rounded bg-purple-100 px-1.5 py-0.5 font-mono text-xs font-semibold text-purple-800">
                                  MCP
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-xs text-slate-500">{tc.tool_name}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="flex items-center gap-1 font-mono text-xs text-slate-500">
                              <Clock className="h-3.5 w-3.5" />
                              {tc.duration_ms}ms
                            </span>
                            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ring-1 ${st.cls}`}>
                              {st.label}
                            </span>
                          </div>
                        </div>
                        <p className="mt-2 text-xs leading-relaxed text-slate-700">{tc.summary}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {trace.reflection && (
              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/35 p-4 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-sm font-bold text-emerald-950">
                    <ShieldCheck className="h-4 w-4 text-emerald-700" />
                    5. 反思护栏与 Checkpointer 状态
                  </span>
                  <span className="font-semibold text-emerald-700">
                    改写 {trace.reflection.guardrail_rewrites ?? 0} 次
                  </span>
                </div>
                <div className="space-y-1 text-slate-700">
                  <div>
                    指南引用：
                    <span className="font-mono font-semibold text-teal-800">
                      {trace.reflection.citations?.length ? trace.reflection.citations.join(", ") : "无"}
                    </span>
                  </div>
                  {(trace.reflection.hitl_interrupted || trace.reflection.hitl_resumed_from) && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      {trace.reflection.hitl_interrupted && (
                        <span className="rounded-md bg-amber-100 px-2 py-0.5 font-mono font-semibold text-amber-900">
                          HITL 断点挂起: {trace.reflection.interrupt_type}
                        </span>
                      )}
                      {trace.reflection.hitl_resumed_from && (
                        <span className="rounded-md bg-teal-100 px-2 py-0.5 font-mono font-semibold text-teal-900">
                          HITL 断点已恢复: {trace.reflection.hitl_resumed_from}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {trace.reflection?.node_spans && trace.reflection.node_spans.length > 0 && (() => {
              const spans = trace.reflection.node_spans;
              const maxEnd = Math.max(
                1,
                ...spans.map((s) => Number(s.start_ms || 0) + Number(s.duration_ms || 0)),
                Number(trace.total_latency_ms || 0)
              );
              return (
                <div className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-sm font-bold text-slate-900">
                      <BarChart3 className="h-4 w-4 text-indigo-700" />
                      6. 节点耗时瀑布图
                    </span>
                    <span className="font-mono text-xs text-slate-500">{spans.length} 个阶段</span>
                  </div>
                  <div className="space-y-2.5">
                    {spans.map((sp, idx) => {
                      const leftPct = Math.min(92, (sp.start_ms / maxEnd) * 100);
                      const widthPct = Math.max(4, Math.min(100 - leftPct, (sp.duration_ms / maxEnd) * 100));
                      const barCls = SPAN_BAR_COLORS[sp.node] || "bg-sky-600";
                      return (
                        <div key={`${sp.node}-${idx}`} className="text-xs">
                          <div className="mb-1 flex items-center justify-between text-slate-700">
                            <span className="truncate font-medium">{sp.label}</span>
                            <span className="shrink-0 font-mono text-slate-500">{sp.duration_ms.toFixed(1)} ms</span>
                          </div>
                          <div className="relative h-2.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                            <div
                              className={`absolute bottom-0 top-0 rounded-full transition-all duration-500 ${barCls}`}
                              style={{ left: `${leftPct}%`, width: `${widthPct}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })()}
          </>
        )}
      </div>
    </aside>
  );
};

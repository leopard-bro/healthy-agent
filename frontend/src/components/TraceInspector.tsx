/** Component C02: Real-Time Explainability Execution Trace Inspector (UC_05 / QA_12) */
import React from "react";
import {
  Activity,
  CheckCircle2,
  Clock,
  Cpu,
  GitBranch,
  Lock,
  ShieldCheck,
  AlertTriangle,
  BarChart3,
  Wrench,
} from "lucide-react";
import type { ExecutionTraceDetail } from "../services/types";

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

interface Props {
  trace: ExecutionTraceDetail | null;
  liveStageLabel: string | null;
  isStreaming: boolean;
}

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  success: { label: "成功", cls: "bg-emerald-50 text-emerald-700 ring-emerald-200" },
  degraded: { label: "已降级", cls: "bg-amber-50 text-amber-800 ring-amber-200" },
  disabled: { label: "已禁用", cls: "bg-slate-100 text-slate-600 ring-slate-200" },
  error: { label: "异常", cls: "bg-red-50 text-red-700 ring-red-200" },
};

export const TraceInspector: React.FC<Props> = ({ trace, liveStageLabel, isStreaming }) => {
  return (
    <aside className="flex h-full flex-col border-l border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50/80 px-4 py-3">
        <div className="flex items-center gap-2">
          <Activity className="h-4 w-4 text-teal-700" />
          <div>
            <h2 className="text-sm font-bold text-[#1B365D]">可解释执行轨迹（C02）</h2>
            <p className="text-[11px] text-slate-500">LangGraph 状态图 · GB/Z 242 工具链实时溯源</p>
          </div>
        </div>
        {trace && (
          <span className="rounded-full bg-slate-200/80 px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-700">
            {trace.total_latency_ms > 0 ? `${trace.total_latency_ms} ms` : "运行中"}
          </span>
        )}
      </div>

      {isStreaming && liveStageLabel && (
        <div className="flex items-center gap-2 border-b border-teal-100 bg-teal-50 px-4 py-2 text-xs font-medium text-teal-900">
          <span className="h-2 w-2 animate-ping rounded-full bg-teal-600" />
          <span>{liveStageLabel}</span>
        </div>
      )}

      <div className="clinical-scroll flex-1 space-y-3 overflow-y-auto p-3.5">
        {!trace ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 p-6 text-center">
            <GitBranch className="mb-2 h-8 w-8 text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">等待发起健康咨询</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
              发送问题后，此处将实时展示本地 PII 隐私脱敏、意图解析、DAG 并行规划、每个工具的耗时与观测摘要及反思护栏核验结果。
            </p>
          </div>
        ) : (
          <>
            {/* Meta Header */}
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between">
                <span className="font-mono text-slate-500">Trace ID: {trace.trace_id}</span>
                <span className="inline-flex items-center gap-1 rounded bg-[#1B365D]/10 px-1.5 py-0.5 font-semibold text-[#1B365D]">
                  <Cpu className="h-3 w-3" />
                  {trace.engine_mode === "llm_openai_compatible"
                    ? "LLM 循证引擎"
                    : trace.engine_mode === "clarifier_direct"
                    ? "HITL 澄清断点"
                    : trace.engine_mode === "hitl_interrupt_paused"
                    ? "HITL 高危断点挂起"
                    : trace.engine_mode === "hitl_safety_abort"
                    ? "HITL 人工安全终止"
                    : "本地离线确定性引擎"}
                </span>
              </div>
            </div>

            {/* Step 1: PII Sanitization Audit (C06) */}
            <div className="rounded-lg border border-rose-200/80 bg-rose-50/40 p-3">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-bold text-rose-900">
                  <Lock className="h-3.5 w-3.5 text-rose-700" />
                  1. 本地 PII 隐私脱敏（C06）
                </span>
                <span className="font-mono text-[10px] text-rose-700">
                  命中 {trace.pii_summary?.masked_count ?? 0} 处 · {trace.pii_summary?.latency_ms ?? 0}ms
                </span>
              </div>
              {trace.pii_summary?.entities && trace.pii_summary.entities.length > 0 ? (
                <div className="mb-1.5 flex flex-wrap gap-1">
                  {trace.pii_summary.entities.map((e) => (
                    <span
                      key={e}
                      className="rounded bg-rose-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-rose-800"
                    >
                      {e}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">输入未检测到明文高敏身份字段，安全放行。</p>
              )}
              <div className="mt-1 rounded bg-white/90 p-2 font-mono text-[10.5px] leading-relaxed text-slate-700 ring-1 ring-rose-100">
                出境脱敏文本：{trace.pii_summary?.sanitized_preview || trace.sanitized_query}
              </div>
            </div>

            {/* Step 2: Intent & Clarification (C07) */}
            {trace.intent_info && trace.intent_info.intent_type && (
              <div className="rounded-lg border border-teal-200/80 bg-teal-50/35 p-3">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-xs font-bold text-teal-900">2. 意图理解与槽位解析（C07）</span>
                  <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-800">
                    {trace.intent_info.intent_type} ({Math.round((trace.intent_info.confidence ?? 0) * 100)}%)
                  </span>
                </div>
                <p className="text-[11px] leading-relaxed text-slate-700">{trace.intent_info.reasoning}</p>
                {trace.intent_info.skill_groups && trace.intent_info.skill_groups.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-slate-500">技能路由：</span>
                    {trace.intent_info.skill_groups.map((sg) => (
                      <span key={sg} className="rounded bg-white px-1.5 py-0.5 text-[10px] font-medium text-teal-800 ring-1 ring-teal-200">
                        {sg}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Step 3: DAG Planning (C08) */}
            {trace.plan_dag && trace.plan_dag.length > 0 && (
              <div className="rounded-lg border border-indigo-200/80 bg-indigo-50/30 p-3">
                <div className="mb-1.5 flex items-center gap-1.5 text-xs font-bold text-indigo-950">
                  <GitBranch className="h-3.5 w-3.5 text-indigo-700" />
                  3. DAG 任务规划拓扑（C08）
                </div>
                <div className="space-y-1.5">
                  {trace.plan_dag.map((st) => (
                    <div key={st.stage} className="rounded bg-white p-2 ring-1 ring-indigo-100">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="font-semibold text-indigo-900">{st.label}</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-bold ${
                            st.parallel ? "bg-indigo-100 text-indigo-800" : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {st.parallel ? "asyncio 并行" : "依赖串联"}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {st.tools.map((tn) => (
                          <span key={tn} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-700">
                            {tn}
                          </span>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Step 4: Tool Executions (C11/C12) */}
            {trace.tool_calls && trace.tool_calls.length > 0 && (
              <div className="rounded-lg border border-slate-200 bg-white p-3">
                <div className="mb-2 flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                  <Wrench className="h-3.5 w-3.5 text-[#1B365D]" />
                  4. 微内核工具执行明细（C11/C12）
                </div>
                <div className="space-y-2">
                  {trace.tool_calls.map((tc, idx) => {
                    const st = STATUS_BADGE[tc.status] || STATUS_BADGE.success;
                    return (
                      <div key={`${tc.tool_name}-${idx}`} className="rounded-lg border border-slate-200/90 bg-slate-50/70 p-2.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="block truncate text-xs font-bold text-slate-800">{tc.display_name}</span>
                              {tc.protocol === "mcp_jsonrpc" && (
                                <span className="shrink-0 rounded bg-purple-100 px-1 py-0.2 font-mono text-[9px] font-bold text-purple-800">
                                  MCP
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-[10px] text-slate-500">
                              {tc.tool_name} · {tc.skill_group}
                            </span>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="flex items-center gap-0.5 font-mono text-[10px] text-slate-500">
                              <Clock className="h-3 w-3" />
                              {tc.duration_ms}ms
                            </span>
                            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ring-1 ${st.cls}`}>
                              {st.label}
                            </span>
                          </div>
                        </div>
                        <p className="mt-1.5 text-[11px] leading-relaxed text-slate-700">{tc.summary}</p>
                        {tc.citations && tc.citations.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {tc.citations.map((c) => (
                              <span
                                key={c}
                                className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-800 ring-1 ring-teal-200"
                              >
                                [{c}]
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Step 5: Reflection Guardrail (C09) */}
            {trace.reflection && (
              <div className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3">
                <div className="mb-1.5 flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                    <ShieldCheck className="h-3.5 w-3.5 text-emerald-700" />
                    5. 反思校验与医疗安全护栏（C09）
                  </span>
                  {trace.reflection.passed ? (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                      <CheckCircle2 className="h-3 w-3" /> 校验通过
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-700">
                      <AlertTriangle className="h-3 w-3" /> 已自动护栏改写
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-700">
                  <div>
                    循证引用编号：
                    {trace.reflection.citations && trace.reflection.citations.length > 0 ? (
                      <span className="font-mono font-semibold text-teal-800">
                        {trace.reflection.citations.join(", ")}
                      </span>
                    ) : (
                      <span className="text-slate-500">无（澄清或纯提示分支）</span>
                    )}
                  </div>
                  <div className="mt-0.5 text-slate-500">
                    临床辅助免责声明：{trace.reflection.disclaimer_appended ? "已强制附加" : "已包含"} · 护栏改写次数：
                    {trace.reflection.guardrail_rewrites ?? 0}
                  </div>
                  {(trace.reflection.hitl_interrupted || trace.reflection.hitl_resumed_from) && (
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {trace.reflection.hitl_interrupted && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
                          Checkpointer 断点挂起: {trace.reflection.interrupt_type}
                        </span>
                      )}
                      {trace.reflection.hitl_resumed_from && (
                        <span className="rounded bg-teal-100 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-900">
                          HITL 断点已原地恢复: {trace.reflection.hitl_resumed_from}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Step 6: OpenTelemetry-Style LangGraph Node Span Waterfall (P2-1) */}
            {trace.reflection?.node_spans && trace.reflection.node_spans.length > 0 && (() => {
              const spans = trace.reflection.node_spans;
              const maxEnd = Math.max(
                1,
                ...spans.map((s) => Number(s.start_ms || 0) + Number(s.duration_ms || 0)),
                Number(trace.total_latency_ms || 0)
              );
              return (
                <div className="rounded-lg border border-slate-200 bg-slate-50/60 p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
                      <BarChart3 className="h-3.5 w-3.5 text-indigo-700" />
                      6. 节点耗时瀑布图（Span Waterfall）
                    </span>
                    <span className="font-mono text-[10px] text-slate-500">{spans.length} spans</span>
                  </div>
                  <div className="space-y-1.5">
                    {spans.map((sp, idx) => {
                      const leftPct = Math.min(92, (sp.start_ms / maxEnd) * 100);
                      const widthPct = Math.max(4, Math.min(100 - leftPct, (sp.duration_ms / maxEnd) * 100));
                      const barCls = SPAN_BAR_COLORS[sp.node] || "bg-sky-600";
                      return (
                        <div key={`${sp.node}-${idx}`} className="text-[10.5px]">
                          <div className="mb-0.5 flex items-center justify-between text-slate-600">
                            <span className="truncate font-medium">{sp.label}</span>
                            <span className="shrink-0 font-mono text-[10px] text-slate-500">
                              {sp.duration_ms.toFixed(1)} ms
                            </span>
                          </div>
                          <div className="relative h-2 w-full overflow-hidden rounded-full bg-slate-200/80">
                            <div
                              className={`absolute top-0 bottom-0 rounded-full ${barCls}`}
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

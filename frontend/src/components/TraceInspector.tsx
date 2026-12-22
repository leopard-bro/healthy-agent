/** Slide-Out Analysis Basis & Technical Trace Drawer — Neutral Hierarchy + Bottleneck-Focused Waterfall */
import React, { useEffect, useState } from "react";
import { AlertTriangle, BookOpen, CheckCircle2, Lock, ShieldCheck, X } from "lucide-react";
import type { ExecutionTraceDetail } from "../services/types";
import {
  formatDuration,
  formatEngineLabel,
  formatIntentLabel,
  formatPiiEntityName,
  formatToolFriendlyName,
} from "../utils/humanize";

const STATUS_BADGE: Record<string, { label: string; cls: string }> = {
  success: { label: "已完成", cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20" },
  degraded: { label: "已降级", cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20" },
  disabled: { label: "未启用", cls: "bg-[#F3F3F0] text-[#6A716E] border border-[rgba(22,25,24,0.08)]" },
  error: { label: "异常", cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20" },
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
    <aside className="flex h-full flex-col bg-[#FFFFFF]">
      {/* Drawer Header */}
      <div className="border-b border-[rgba(22,25,24,0.08)] px-5 py-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-[#161918]">
              {canViewTechnical ? "分析依据与执行溯源" : "分析依据"}
            </h2>
            <p className="mt-0.5 text-xs text-[#6A716E]">
              {canViewTechnical
                ? "循证参考来源、隐私脱敏与各节点执行耗时"
                : "本次健康建议的参考档案、临床指南与隐私保护"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-[#6A716E] transition-colors duration-150 hover:bg-[#F3F3F0] hover:text-[#161918] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#161918]"
            aria-label="关闭分析依据"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        {/* Dual-Mode Segmented Switch */}
        {canViewTechnical && (
          <div className="mt-3 grid grid-cols-2 rounded-lg bg-[#EFEEEB] p-1">
            <button
              type="button"
              onClick={() => setViewMode("friendly")}
              className={`h-7 rounded-md text-xs font-medium transition-colors duration-150 ${
                effectiveMode === "friendly"
                  ? "bg-[#FFFFFF] text-[#161918] shadow-[0_1px_2px_rgba(22,25,24,0.06)]"
                  : "text-[#525856] hover:text-[#161918]"
              }`}
            >
              通俗解读
            </button>
            <button
              type="button"
              onClick={() => setViewMode("technical")}
              className={`h-7 rounded-md text-xs font-medium transition-colors duration-150 ${
                effectiveMode === "technical"
                  ? "bg-[#FFFFFF] text-[#161918] shadow-[0_1px_2px_rgba(22,25,24,0.06)]"
                  : "text-[#525856] hover:text-[#161918]"
              }`}
            >
              技术溯源
            </button>
          </div>
        )}
      </div>

      {isStreaming && liveStageLabel && (
        <div className="flex items-center gap-2 border-b border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] px-5 py-2.5 text-xs font-medium text-[#161918]">
          <span className="h-3 w-3 shrink-0 animate-spin rounded-full border-2 border-[#0F766E] border-t-transparent" />
          <span>{liveStageLabel}</span>
        </div>
      )}

      <div className="clinical-scroll flex-1 space-y-4 overflow-y-auto p-5">
        {!trace ? (
          <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-[rgba(22,25,24,0.14)] bg-[#F7F7F5] p-8 text-center">
            <BookOpen className="mb-3 h-6 w-6 text-[#6A716E]" strokeWidth={1.5} />
            <p className="text-sm font-medium text-[#161918]">暂无分析记录</p>
            <p className="mt-1 text-xs leading-5 text-[#6A716E]">
              发起健康咨询后，可在此核对调取的体征档案、临床指南编号与隐私保护明细。
            </p>
          </div>
        ) : effectiveMode === "friendly" ? (
          /* ==================== FRIENDLY USER VIEW ==================== */
          <>
            <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-medium text-[#161918]">
                  {formatIntentLabel(trace.intent_info?.intent_type)}
                </span>
                {trace.total_latency_ms > 0 && (
                  <span className="font-mono text-xs text-[#6A716E] tabular-nums">
                    耗时 {formatDuration(trace.total_latency_ms)}
                  </span>
                )}
              </div>
              <p className="mt-1 font-mono text-xs text-[#6A716E]">
                引擎：{formatEngineLabel(trace.engine_mode)}
              </p>
            </div>

            <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#161918]">
                <Lock className="h-4 w-4 text-[#15803D]" strokeWidth={1.5} />
                <span>个人隐私保护</span>
              </div>
              {trace.pii_summary?.entities && trace.pii_summary.entities.length > 0 ? (
                <>
                  <p className="mt-2 text-xs leading-5 text-[#525856]">
                    系统已在本地隐藏提问中的{" "}
                    <strong className="font-mono font-medium text-[#161918]">
                      {trace.pii_summary.masked_count ?? trace.pii_summary.entities.length}
                    </strong>{" "}
                    处敏感身份信息：
                  </p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {trace.pii_summary.entities.map((e) => (
                      <span
                        key={e}
                        className="rounded border border-[#15803D]/20 bg-[#F0FDF4] px-2 py-0.5 text-xs text-[#15803D]"
                      >
                        已隐藏 {formatPiiEntityName(e)}
                      </span>
                    ))}
                  </div>
                </>
              ) : (
                <p className="mt-2 text-xs leading-5 text-[#525856]">
                  本次提问未包含手机号、身份证号等敏感身份信息，已安全进入健康分析。
                </p>
              )}
            </div>

            <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
              <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[#161918]">
                <BookOpen className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
                <span>参考档案与临床指南</span>
              </div>
              {trace.tool_calls && trace.tool_calls.length > 0 ? (
                <div className="space-y-3">
                  {trace.tool_calls.map((tc, idx) => (
                    <div
                      key={`${tc.tool_name}-${idx}`}
                      className="rounded-lg border border-[rgba(22,25,24,0.06)] bg-[#F7F7F5] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-medium text-[#161918]">
                          {formatToolFriendlyName(tc.tool_name, tc.display_name)}
                        </span>
                        <span className="text-xs text-[#15803D]">已完成</span>
                      </div>
                      <p className="mt-1.5 text-xs leading-5 text-[#525856]">{tc.summary}</p>
                      {tc.citations && tc.citations.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-1.5">
                          {tc.citations.map((c) => (
                            <span key={c} className="evidence-tick">
                              [{c}]
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#6A716E]">本次为对话引导或安全提示，未额外调取历史体征。</p>
              )}
            </div>

            {trace.reflection && (
              <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-4">
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-sm font-semibold text-[#161918]">
                    <ShieldCheck className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
                    <span>安全合规核验</span>
                  </span>
                  {trace.reflection.passed !== false ? (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#15803D]">
                      <CheckCircle2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                      审核通过
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 text-xs font-medium text-[#B45309]">
                      <AlertTriangle className="h-3.5 w-3.5" strokeWidth={1.5} />
                      已规范表述
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs leading-5 text-[#525856]">
                  已核查建议不含违规确诊或擅自停药诱导，并附带居家参考提示。
                </p>
              </div>
            )}
          </>
        ) : (
          /* ==================== TECHNICAL TRACE VIEW (CLINICIAN / ADMIN) ==================== */
          <>
            <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-4 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-mono text-[#525856]">Trace {trace.trace_id}</span>
                <span className="font-mono font-medium text-[#161918]">
                  {formatEngineLabel(trace.engine_mode)}
                </span>
              </div>
              <div className="mt-2 flex flex-wrap gap-4 font-mono text-[#6A716E] tabular-nums">
                <span>
                  总耗时：{trace.total_latency_ms > 0 ? formatDuration(trace.total_latency_ms) : "运行中"}
                </span>
                {trace.reflection?.ttft_ms ? <span>TTFT：{trace.reflection.ttft_ms} ms</span> : null}
                {trace.reflection?.planner_mode ? (
                  <span>Planner：{trace.reflection.planner_mode}</span>
                ) : null}
              </div>
            </div>

            {/* 1. PII */}
            <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[#161918]">1. 本地 PII 隐私脱敏</span>
                <span className="font-mono text-xs text-[#6A716E] tabular-nums">
                  命中 {trace.pii_summary?.masked_count ?? 0} 处 · {trace.pii_summary?.latency_ms ?? 0} ms
                </span>
              </div>
              {trace.pii_summary?.entities && trace.pii_summary.entities.length > 0 ? (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {trace.pii_summary.entities.map((e) => (
                    <span
                      key={e}
                      className="rounded border border-[#DC2626]/20 bg-[#FEF2F2] px-1.5 py-0.5 font-mono text-xs text-[#DC2626]"
                    >
                      {e}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-[#6A716E]">未检出明文高敏字段，安全放行。</p>
              )}
              <div className="mt-2 rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-3 font-mono text-xs leading-5 text-[#161918]">
                {trace.pii_summary?.sanitized_preview || trace.sanitized_query}
              </div>
            </div>

            {/* 2. Intent */}
            {trace.intent_info && trace.intent_info.intent_type && (
              <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#161918]">2. 意图解析与技能路由</span>
                  <span className="font-mono text-xs text-[#525856] tabular-nums">
                    {trace.intent_info.intent_type} ({Math.round((trace.intent_info.confidence ?? 0) * 100)}%)
                  </span>
                </div>
                <p className="text-xs leading-5 text-[#525856]">{trace.intent_info.reasoning}</p>
                {trace.intent_info.skill_groups && trace.intent_info.skill_groups.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {trace.intent_info.skill_groups.map((sg) => (
                      <span
                        key={sg}
                        className="rounded border border-[rgba(22,25,24,0.08)] bg-[#F3F3F0] px-2 py-0.5 text-xs text-[#161918]"
                      >
                        {sg}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* 3. DAG Plan */}
            {trace.plan_dag && trace.plan_dag.length > 0 && (
              <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
                <div className="mb-3 text-xs font-semibold text-[#161918]">3. 两阶段 DAG 任务编排</div>
                <div className="space-y-2">
                  {trace.plan_dag.map((st) => (
                    <div
                      key={st.stage}
                      className="rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-3"
                    >
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-[#161918]">{st.label}</span>
                        <span className="font-mono text-[#6A716E]">
                          {st.parallel ? "并发" : "串联"}
                        </span>
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {st.tools.map((tn) => (
                          <span
                            key={tn}
                            className="rounded border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] px-2 py-0.5 font-mono text-xs text-[#525856]"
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

            {/* 4. Tool Calls */}
            {trace.tool_calls && trace.tool_calls.length > 0 && (
              <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
                <div className="mb-3 text-xs font-semibold text-[#161918]">4. 工具调用与沙箱耗时</div>
                <div className="space-y-2">
                  {trace.tool_calls.map((tc, idx) => {
                    const st = STATUS_BADGE[tc.status] || STATUS_BADGE.success;
                    return (
                      <div
                        key={`${tc.tool_name}-${idx}`}
                        className="rounded-lg border border-[rgba(22,25,24,0.08)] bg-[#F7F7F5] p-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-medium text-[#161918]">{tc.display_name}</span>
                              {tc.protocol === "mcp_jsonrpc" && (
                                <span className="rounded border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] px-1.5 py-0.5 font-mono text-xs text-[#161918]">
                                  MCP
                                </span>
                              )}
                            </div>
                            <span className="font-mono text-xs text-[#6A716E]">{tc.tool_name}</span>
                          </div>
                          <div className="flex shrink-0 items-center gap-2">
                            <span className="font-mono text-xs text-[#525856] tabular-nums">
                              {tc.duration_ms} ms
                            </span>
                            <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${st.cls}`}>
                              {st.label}
                            </span>
                          </div>
                        </div>
                        <p className="mt-2 text-xs leading-5 text-[#525856]">{tc.summary}</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* 5. Reflection & Guardrail */}
            {trace.reflection && (
              <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-semibold text-[#161918]">5. 反思护栏与 Checkpointer</span>
                  <span className="font-mono text-[#525856] tabular-nums">
                    改写 {trace.reflection.guardrail_rewrites ?? 0} 次
                  </span>
                </div>
                <div className="space-y-2 text-[#525856]">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span>指南引用：</span>
                    {trace.reflection.citations && trace.reflection.citations.length > 0 ? (
                      trace.reflection.citations.map((c) => (
                        <span key={c} className="evidence-tick">
                          [{c}]
                        </span>
                      ))
                    ) : (
                      <span className="font-mono text-[#6A716E]">无</span>
                    )}
                  </div>
                  {(trace.reflection.hitl_interrupted || trace.reflection.hitl_resumed_from) && (
                    <div className="flex flex-wrap gap-1.5">
                      {trace.reflection.hitl_interrupted && (
                        <span className="rounded border border-[#B45309]/25 bg-[#FFFBEB] px-2 py-0.5 font-mono text-xs text-[#B45309]">
                          HITL 挂起: {trace.reflection.interrupt_type}
                        </span>
                      )}
                      {trace.reflection.hitl_resumed_from && (
                        <span className="rounded border border-[#15803D]/25 bg-[#F0FDF4] px-2 py-0.5 font-mono text-xs text-[#15803D]">
                          HITL 恢复: {trace.reflection.hitl_resumed_from}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* 6. Node Span Waterfall — Single-Accent Bottleneck Highlight (Zero Rainbow) */}
            {trace.reflection?.node_spans &&
              trace.reflection.node_spans.length > 0 &&
              (() => {
                const spans = trace.reflection.node_spans;
                const maxEnd = Math.max(
                  1,
                  ...spans.map((s) => Number(s.start_ms || 0) + Number(s.duration_ms || 0)),
                  Number(trace.total_latency_ms || 0)
                );
                let bottleneckIdx = 0;
                spans.forEach((s, idx) => {
                  if (s.duration_ms > spans[bottleneckIdx].duration_ms) {
                    bottleneckIdx = idx;
                  }
                });
                return (
                  <div className="rounded-xl border border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <span className="text-xs font-semibold text-[#161918]">6. 节点耗时瀑布图</span>
                      <span className="font-mono text-xs text-[#6A716E] tabular-nums">
                        {spans.length} 阶段 · 深色为瓶颈
                      </span>
                    </div>
                    <div className="space-y-3">
                      {spans.map((sp, idx) => {
                        const leftPct = Math.min(92, (sp.start_ms / maxEnd) * 100);
                        const widthPct = Math.max(
                          3,
                          Math.min(100 - leftPct, (sp.duration_ms / maxEnd) * 100)
                        );
                        const isBottleneck = idx === bottleneckIdx && spans.length > 1;
                        return (
                          <div key={`${sp.node}-${idx}`} className="text-xs">
                            <div className="mb-1 flex items-center justify-between gap-2">
                              <span
                                className={`truncate ${
                                  isBottleneck
                                    ? "font-medium text-[#161918]"
                                    : "text-[#525856]"
                                }`}
                              >
                                {sp.label}
                              </span>
                              <span className="shrink-0 font-mono text-[#525856] tabular-nums">
                                {sp.duration_ms.toFixed(1)} ms
                              </span>
                            </div>
                            <div className="relative h-2 w-full overflow-hidden rounded bg-[#EFEEEB]">
                              <div
                                className={`absolute bottom-0 top-0 rounded ${
                                  isBottleneck ? "bg-[#0F766E]" : "bg-[#A8ABA9]"
                                }`}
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

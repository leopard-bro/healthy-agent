/** System Operations, Security & Traceability Dashboard — Vercel Unified Metric Ribbon, Single-Accent Chart & Ranked List */
import React, { useCallback, useEffect, useMemo, useState } from "react";
import { Eye, RefreshCw, Terminal } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { apiClient } from "../services/apiClient";
import type { HealthProbeInfo, ObservabilitySummary } from "../services/types";
import {
  formatDuration,
  formatEngineLabel,
  formatIntentLabel,
  formatPiiEntityName,
  formatToolChartLabel,
} from "../utils/humanize";
import { SkeletonDashboard } from "./ui/HealthVisuals";

interface Props {
  healthInfo?: HealthProbeInfo | null;
  onRefreshHealth?: () => void;
  onInspectTrace: (traceId: string) => void;
}

interface OpsTooltipProps {
  active?: boolean;
  label?: string;
  payload?: Array<{ value?: number; payload?: { avg_latency_ms?: number; display_name?: string } }>;
}

const OpsBarTooltip: React.FC<OpsTooltipProps> = ({ active, label, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0];
  const calls = item.value ?? 0;
  const avgMs = item.payload?.avg_latency_ms ?? 0;
  return (
    <div className="surface-panel rounded-lg px-3 py-2 text-xs">
      <div className="font-medium text-[#0F172A]">{item.payload?.display_name || label}</div>
      <div className="mt-1.5 space-y-0.5 font-mono text-[#475569] tabular-nums">
        <div className="flex items-center justify-between gap-4">
          <span>累计调用</span>
          <span className="font-medium text-[#0F172A]">{calls} 次</span>
        </div>
        <div className="flex items-center justify-between gap-4">
          <span>平均耗时</span>
          <span className="font-medium text-[#0F172A]">
            {avgMs > 0 ? formatDuration(avgMs) : "0 ms"}
          </span>
        </div>
      </div>
    </div>
  );
};

export const ObservabilityDashboard: React.FC<Props> = ({
  healthInfo,
  onRefreshHealth,
  onInspectTrace,
}) => {
  const [summary, setSummary] = useState<ObservabilitySummary | null>(null);
  const [promText, setPromText] = useState<string>("");
  const [showProm, setShowProm] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      onRefreshHealth?.();
      const [sum, prom] = await Promise.all([
        apiClient.getObservabilitySummary(),
        apiClient.getPrometheusMetricsText().catch(() => ""),
      ]);
      setSummary(sum);
      setPromText(prom);
    } finally {
      setLoading(false);
    }
  }, [onRefreshHealth]);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  const humanizedTools = useMemo(() => {
    if (!summary) return [];
    return summary.tool_metrics.map((t) => ({
      ...t,
      short_label: formatToolChartLabel(t.tool_name, t.display_name),
    }));
  }, [summary]);

  const maxToolCalls = useMemo(
    () => Math.max(0, ...humanizedTools.map((t) => t.call_count)),
    [humanizedTools]
  );

  const humanizedIntents = useMemo(() => {
    if (!summary) return [];
    return [...summary.intent_distribution]
      .sort((a, b) => b.value - a.value)
      .map((item) => ({
        ...item,
        label: formatIntentLabel(item.name),
      }));
  }, [summary]);

  const maxIntentVal = useMemo(
    () => Math.max(1, ...humanizedIntents.map((i) => i.value)),
    [humanizedIntents]
  );

  if (!summary) {
    return <SkeletonDashboard />;
  }

  const { kpis, checkpointer } = summary;

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-[#F8FAFC] p-6 lg:p-8">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Quiet Editorial Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#0F172A]">平台运行与安全监控</h2>
            <p className="mt-1 text-sm text-[#475569]">
              监控本地模型服务、隐私脱敏拦截、人工复核断点、工具调用频次与审计轨迹
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setShowProm((v) => !v)}
              className="surface-card inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9]"
            >
              <Terminal className="h-4 w-4 text-[#64748B]" strokeWidth={1.5} />
              <span>{showProm ? "收起原始指标" : "Prometheus 指标"}</span>
            </button>
            <button
              type="button"
              onClick={() => loadData()}
              disabled={loading}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-[#18181B] px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#27272A] active:scale-[0.98] disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} strokeWidth={1.5} />
              <span>刷新数据</span>
            </button>
          </div>
        </div>

        {/* Quiet Flat Infrastructure Telemetry Strip */}
        {healthInfo && (
          <div className="surface-card flex flex-wrap items-center justify-between gap-4 rounded-xl px-5 py-3 text-xs">
            <div className="flex flex-wrap items-center gap-6">
              <div>
                <span className="text-[#64748B]">推理模型：</span>
                <span className="font-mono font-medium text-[#0F172A]">
                  {formatEngineLabel(healthInfo.llm_mode)}
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">向量索引：</span>
                <span className="font-mono text-[#0F172A] tabular-nums">
                  {healthInfo.middleware.embedding_model || "本地索引"} ({healthInfo.middleware.vector_docs} 篇)
                </span>
              </div>
              <div>
                <span className="text-[#64748B]">存储 / 缓存：</span>
                <span className="font-mono text-[#0F172A]">
                  {healthInfo.middleware.database === "postgresql" ? "PostgreSQL" : "SQLite"} /{" "}
                  {healthInfo.middleware.cache === "redis" ? "Redis" : "内存 TTL"}
                </span>
              </div>
            </div>
            <div className="inline-flex items-center gap-2 font-mono text-[#15803D] tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-[#15803D]" />
              <span>200 OK · {summary.uptime_seconds}s</span>
            </div>
          </div>
        )}

        {/* Vercel-Style Unified Metric Ribbon (Single Hairline Surface + Inner 1px Dividers) */}
        <div className="surface-card overflow-hidden rounded-xl">
          <div className="grid grid-cols-1 divide-y divide-[rgba(15,23,42,0.08)] sm:grid-cols-2 sm:divide-y-0 lg:grid-cols-4 lg:divide-x">
            <div className="p-5 sm:border-b sm:border-r sm:border-[rgba(15,23,42,0.08)] lg:border-b-0 lg:border-r-0">
              <div className="text-xs font-medium text-[#64748B]">累计健康咨询次数</div>
              <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
                {kpis.total_traces}
                <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">次</span>
              </div>
              <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
                均值 {formatDuration(kpis.avg_turn_latency_ms) || "0 ms"} · P95{" "}
                {formatDuration(kpis.p95_turn_latency_ms) || "0 ms"}
              </p>
            </div>

            <div className="p-5 sm:border-b sm:border-[rgba(15,23,42,0.08)] lg:border-b-0">
              <div className="text-xs font-medium text-[#64748B]">隐私信息自动脱敏</div>
              <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
                {kpis.total_pii_masked}
                <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">处</span>
              </div>
              <p className="mt-3 truncate text-xs text-[#475569]">
                {summary.pii_entity_breakdown.length > 0
                  ? summary.pii_entity_breakdown
                      .slice(0, 3)
                      .map((e) => formatPiiEntityName(e.entity))
                      .join("、")
                  : "暂无敏感实体命中"}
              </p>
            </div>

            <div className="p-5 sm:border-r sm:border-[rgba(15,23,42,0.08)] lg:border-r-0">
              <div className="text-xs font-medium text-[#64748B]">人工二次确认（HITL）</div>
              <div
                className={`mt-3 font-mono text-3xl font-medium leading-none tabular-nums ${
                  checkpointer.interrupted_threads > 0 ? "text-[#B45309]" : "text-[#0F172A]"
                }`}
              >
                {kpis.hitl_interrupts} / {kpis.hitl_resumes}
                <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">挂起/恢复</span>
              </div>
              <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
                会话 {checkpointer.persisted_threads} 个 · 待确认 {checkpointer.interrupted_threads} 个
              </p>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-[#64748B]">服务请求与安全护栏</div>
              <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
                {kpis.http_requests_since_boot}
                <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">次请求</span>
              </div>
              <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
                护栏改写 {kpis.total_guardrail_rewrites} · 限流拦截 {kpis.rate_limit_blocked}
              </p>
            </div>
          </div>
        </div>

        {/* Collapsible Prometheus Metrics */}
        {showProm && (
          <div className="animate-fade-rise rounded-xl border border-[#27272A] bg-[#18181B] p-5 text-[#E4E4E7]">
            <div className="mb-3 flex items-center justify-between text-xs">
              <span className="font-mono font-medium text-[#FFFFFF]">GET /metrics (Prometheus)</span>
              <span className="font-mono text-[#4ADE80]">ACTIVE</span>
            </div>
            <pre className="clinical-scroll max-h-64 overflow-auto font-mono text-xs leading-5 text-[#D4D4D8]">
              {promText || "# 暂无指标输出"}
            </pre>
          </div>
        )}

        {/* Asymmetric 8:4 Data Row: Primary Tool Chart + Narrow Ranked Intent List */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          <div className="surface-card rounded-xl p-6 xl:col-span-8">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-semibold text-[#0F172A]">临床工具调用分布</h3>
                <p className="mt-0.5 text-xs text-[#64748B]">炭墨柱体标记累计调用最高的核心工具</p>
              </div>
              <span className="font-mono text-xs text-[#64748B] tabular-nums">
                {humanizedTools.length} 项工具
              </span>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={humanizedTools} margin={{ top: 8, right: 12, left: -12, bottom: 12 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" vertical={false} />
                  <XAxis
                    dataKey="short_label"
                    tick={{ fontSize: 12, fill: "#475569" }}
                    interval={0}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 12, fill: "#64748B", fontFamily: "IBM Plex Mono, monospace" }}
                    allowDecimals={false}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip cursor={{ fill: "rgba(15,23,42,0.04)" }} content={<OpsBarTooltip />} />
                  <Bar
                    isAnimationActive={false}
                    dataKey="call_count"
                    radius={[4, 4, 0, 0]}
                    maxBarSize={44}
                    name="call_count"
                  >
                    {humanizedTools.map((entry) => (
                      <Cell
                        key={entry.tool_name}
                        fill={
                          maxToolCalls > 0 && entry.call_count === maxToolCalls
                            ? "#18181B"
                            : "#CBD5E1"
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Narrow Ranked List with Thin Neutral Bars */}
          <div className="surface-card flex flex-col justify-between rounded-xl p-6 xl:col-span-4">
            <div>
              <h3 className="text-base font-semibold text-[#0F172A]">咨询意图排行</h3>
              <p className="mt-0.5 text-xs text-[#64748B]">按路由命中频次排序</p>

              {humanizedIntents.length > 0 ? (
                <div className="mt-5 space-y-3">
                  {humanizedIntents.map((item, idx) => {
                    const pct = Math.max(6, Math.round((item.value / maxIntentVal) * 100));
                    return (
                      <div key={item.name} className="space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="truncate font-medium text-[#0F172A]">{item.label}</span>
                          <span className="font-mono text-[#475569] tabular-nums">{item.value} 次</span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-[#E2E8F0]">
                          <div
                            className={`h-full rounded-full ${
                              idx === 0 ? "bg-[#18181B]" : "bg-[#94A3B8]"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="py-10 text-center text-xs text-[#64748B]">暂无咨询记录</p>
              )}
            </div>

            <div className="mt-6 border-t border-[rgba(15,23,42,0.08)] pt-4">
              <div className="mb-2 text-xs font-medium text-[#64748B]">已脱敏隐私实体</div>
              <div className="flex flex-wrap gap-2">
                {summary.pii_entity_breakdown.length === 0 ? (
                  <span className="text-xs text-[#64748B]">暂未检出个人敏感身份信息</span>
                ) : (
                  summary.pii_entity_breakdown.map((p) => (
                    <span
                      key={p.entity}
                      className="rounded border border-[rgba(15,23,42,0.1)] bg-[#F8FAFC] px-2 py-0.5 font-mono text-xs text-[#0F172A] tabular-nums"
                    >
                      {formatPiiEntityName(p.entity)} {p.count}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Traces Audit Table */}
        <div className="surface-card rounded-xl p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-semibold text-[#0F172A]">近期咨询执行审计</h3>
            <span className="font-mono text-xs text-[#64748B] tabular-nums">
              最近 {summary.recent_traces.length} 条
            </span>
          </div>

          <div className="overflow-x-auto rounded-lg shadow-[0_0_0_1px_rgba(15,23,42,0.08)]">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="border-b border-[rgba(15,23,42,0.08)] bg-[#F8FAFC] text-xs text-[#475569]">
                <tr>
                  <th className="px-4 py-2.5 font-medium">咨询类型</th>
                  <th className="px-4 py-2.5 font-medium">分析引擎</th>
                  <th className="px-4 py-2.5 font-medium">调用工具</th>
                  <th className="px-4 py-2.5 font-medium">隐私保护</th>
                  <th className="px-4 py-2.5 font-medium">响应耗时</th>
                  <th className="px-4 py-2.5 text-right font-medium">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[rgba(15,23,42,0.06)] bg-[#FFFFFF]">
                {summary.recent_traces.map((rt) => (
                  <tr
                    key={rt.trace_id}
                    className="transition-colors duration-150 hover:bg-[#F8FAFC]"
                  >
                    <td className="px-4 py-3 font-medium text-[#0F172A]">
                      {formatIntentLabel(rt.intent_type)}
                    </td>
                    <td className="px-4 py-3 text-xs text-[#475569]">
                      <span className="font-mono">{formatEngineLabel(rt.engine_mode)}</span>
                      {rt.hitl_interrupted && (
                        <span className="ml-2 rounded border border-[#B45309]/25 bg-[#FFFBEB] px-1.5 py-0.5 text-xs text-[#B45309]">
                          待确认
                        </span>
                      )}
                      {rt.hitl_resumed_from && (
                        <span className="ml-2 rounded border border-[#15803D]/25 bg-[#F0FDF4] px-1.5 py-0.5 text-xs text-[#15803D]">
                          已恢复
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#475569] tabular-nums">
                      {rt.tool_count} 项
                    </td>
                    <td className="px-4 py-3 font-mono text-xs tabular-nums">
                      {rt.pii_masked > 0 ? (
                        <span className="text-[#DC2626]">脱敏 {rt.pii_masked} 处</span>
                      ) : (
                        <span className="text-[#64748B]">无敏感词</span>
                      )}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-[#0F172A] tabular-nums">
                      {formatDuration(rt.total_latency_ms) || `${rt.total_latency_ms} ms`}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectTrace(rt.trace_id)}
                        className="surface-card inline-flex h-7 items-center gap-1 rounded-md px-2.5 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#18181B]"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                        <span>回放溯源</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
};

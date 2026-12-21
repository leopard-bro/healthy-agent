/** System Operations, Security & Traceability Dashboard — Glassmorphism Telemetry & Skeleton Loading */
import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Clock,
  Cpu,
  Database,
  Eye,
  Gauge,
  Lock,
  PauseCircle,
  RefreshCw,
  Server,
  ShieldCheck,
  Terminal,
} from "lucide-react";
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

const INTENT_COLORS = ["#4f46e5", "#0d9488", "#0284c7", "#d97706", "#e11d48", "#64748b"];

export const ObservabilityDashboard: React.FC<Props> = ({ healthInfo, onRefreshHealth, onInspectTrace }) => {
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

  if (!summary) {
    return <SkeletonDashboard />;
  }

  const { kpis, checkpointer } = summary;
  const humanizedTools = summary.tool_metrics.map((t) => ({
    ...t,
    short_label: formatToolChartLabel(t.tool_name, t.display_name),
  }));
  const humanizedIntents = summary.intent_distribution.map((item) => ({
    ...item,
    label: formatIntentLabel(item.name),
  }));

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-transparent p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-700 text-white shadow-md shadow-indigo-600/20">
                <Gauge className="h-5 w-5" />
              </div>
              平台运行与安全监控
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              实时监控模型服务、隐私脱敏拦截、人工复核断点、工具调用频次与全链路审计轨迹
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowProm((v) => !v)}
              className="glass-pill inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200/70 transition hover:bg-white"
            >
              <Terminal className="h-4 w-4 text-indigo-600" />
              {showProm ? "收起原始指标" : "Prometheus 原始指标"}
            </button>
            <button
              type="button"
              onClick={() => loadData()}
              disabled={loading}
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 to-violet-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:from-indigo-700 hover:to-violet-700 disabled:opacity-60"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              刷新数据
            </button>
          </div>
        </div>

        {/* Glowing Infrastructure Health Telemetry Strip */}
        {healthInfo && (
          <div className="card-soft flex flex-wrap items-center justify-between gap-4 rounded-2xl px-5 py-3.5 text-sm">
            <div className="flex flex-wrap items-center gap-5">
              <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
                <Cpu className="h-4 w-4 text-indigo-600" />
                推理模型：{formatEngineLabel(healthInfo.llm_mode)}
              </span>
              <span className="inline-flex items-center gap-2 text-slate-600">
                <Database className="h-4 w-4 text-teal-600" />
                向量库：{healthInfo.middleware.embedding_model || "本地索引"}（{healthInfo.middleware.vector_docs} 篇指南）
              </span>
              <span className="inline-flex items-center gap-2 text-slate-600">
                <Server className="h-4 w-4 text-slate-500" />
                存储：{healthInfo.middleware.database === "postgresql" ? "PostgreSQL" : "SQLite WAL"} · 缓存：
                {healthInfo.middleware.cache === "redis" ? "Redis" : "内存 TTL"}
              </span>
            </div>
            <span className="inline-flex items-center gap-2 rounded-full bg-emerald-50/90 px-3.5 py-1 text-xs font-semibold text-emerald-700 ring-1 ring-emerald-200/80 tabular-nums">
              <span className="relative flex h-2 w-2">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
              </span>
              运行正常 · {summary.uptime_seconds}s
            </span>
          </div>
        )}

        {/* KPI Cards with Glass Hover & Icon Medallions */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>累计健康咨询次数</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-500/12 text-teal-600">
                <Clock className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-slate-900 tabular-nums">{kpis.total_traces}</span>
              <span className="text-sm text-slate-500">次分析</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              平均耗时 {formatDuration(kpis.avg_turn_latency_ms) || "0 ms"} · P95{" "}
              {formatDuration(kpis.p95_turn_latency_ms) || "0 ms"}
            </p>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>隐私信息自动脱敏</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600">
                <Lock className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-rose-700 tabular-nums">{kpis.total_pii_masked}</span>
              <span className="text-sm text-slate-500">处已保护</span>
            </div>
            <p className="mt-2 truncate text-xs text-slate-500">
              类型：
              {summary.pii_entity_breakdown.length > 0
                ? summary.pii_entity_breakdown
                    .slice(0, 3)
                    .map((e) => formatPiiEntityName(e.entity))
                    .join("、")
                : "暂无敏感词命中"}
            </p>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>人工二次确认（HITL）</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600">
                <PauseCircle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-amber-700 tabular-nums">
                {kpis.hitl_interrupts} / {kpis.hitl_resumes}
              </span>
              <span className="text-sm text-slate-500">挂起 / 恢复</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              已保存会话 {checkpointer.persisted_threads} 个 · 待确认 {checkpointer.interrupted_threads} 个
            </p>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>安全护栏与服务状态</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <ShieldCheck className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <span className="text-3xl font-bold tracking-tight text-emerald-700 tabular-nums">
                {kpis.http_requests_since_boot}
              </span>
              <span className="text-sm text-slate-500">次请求</span>
            </div>
            <p className="mt-2 text-xs text-slate-500 tabular-nums">
              护栏改写 {kpis.total_guardrail_rewrites} 次 · 限流拦截 {kpis.rate_limit_blocked} 次
            </p>
          </div>
        </div>

        {/* Collapsible Prometheus Metrics */}
        {showProm && (
          <div className="animate-fade-slide-up rounded-3xl border border-slate-700/80 bg-slate-950/92 p-5 text-emerald-300 shadow-xl backdrop-blur-xl">
            <div className="mb-3 flex items-center justify-between text-sm text-slate-300">
              <span className="font-mono font-semibold">GET /metrics (Prometheus 文本格式)</span>
              <span className="rounded-full bg-emerald-900/60 px-3 py-0.5 text-xs text-emerald-300 ring-1 ring-emerald-500/30">
                实时采集就绪
              </span>
            </div>
            <pre className="clinical-scroll max-h-64 overflow-auto font-mono text-xs leading-relaxed">
              {promText || "# 暂无指标输出"}
            </pre>
          </div>
        )}

        {/* Charts Grid */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
          <div className="card-soft glass-card-hover rounded-3xl p-6 xl:col-span-7">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
                <BarChart3 className="h-5 w-5 text-indigo-600" />
                各健康分析工具调用次数
              </h3>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={humanizedTools} margin={{ top: 8, right: 16, left: 0, bottom: 16 }}>
                  <defs>
                    <linearGradient id="gradToolBar" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#4f46e5" stopOpacity={0.95} />
                      <stop offset="100%" stopColor="#0d9488" stopOpacity={0.75} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" vertical={false} />
                  <XAxis
                    dataKey="short_label"
                    tick={{ fontSize: 12, fill: "#475569" }}
                    interval={0}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis tick={{ fontSize: 12, fill: "#475569" }} allowDecimals={false} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      fontSize: 13,
                      borderRadius: 14,
                      background: "rgba(255,255,255,0.92)",
                      backdropFilter: "blur(12px)",
                      border: "1px solid rgba(255,255,255,0.95)",
                      boxShadow: "0 12px 28px -6px rgba(15,23,42,0.12)",
                    }}
                    formatter={(value: number, name: string) => [
                      name === "call_count" ? `${value} 次` : `${value} ms`,
                      name === "call_count" ? "累计调用" : "平均耗时",
                    ]}
                  />
                  <Bar dataKey="call_count" fill="url(#gradToolBar)" radius={[8, 8, 0, 0]} name="call_count" />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-6 xl:col-span-5">
            <h3 className="mb-4 flex items-center gap-2 text-base font-bold text-slate-900">
              <Activity className="h-5 w-5 text-indigo-600" />
              咨询意图与隐私脱敏分布
            </h3>
            {humanizedIntents.length > 0 ? (
              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={humanizedIntents}
                    layout="vertical"
                    margin={{ top: 0, right: 18, left: 6, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" horizontal={false} />
                    <XAxis type="number" tick={{ fontSize: 12, fill: "#475569" }} allowDecimals={false} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="label" width={104} tick={{ fontSize: 12, fill: "#334155" }} axisLine={false} tickLine={false} />
                    <Tooltip
                      contentStyle={{
                        fontSize: 13,
                        borderRadius: 14,
                        background: "rgba(255,255,255,0.92)",
                        border: "1px solid rgba(255,255,255,0.95)",
                        boxShadow: "0 12px 28px -6px rgba(15,23,42,0.12)",
                      }}
                    />
                    <Bar dataKey="value" radius={[0, 8, 8, 0]} name="次数">
                      {humanizedIntents.map((entry, idx) => (
                        <Cell key={entry.name} fill={INTENT_COLORS[idx % INTENT_COLORS.length]} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-slate-400">暂无咨询记录</p>
            )}

            <div className="mt-4 border-t border-slate-200/60 pt-4">
              <p className="mb-2 text-xs font-semibold text-slate-500">已保护的隐私实体统计：</p>
              <div className="flex flex-wrap gap-2">
                {summary.pii_entity_breakdown.length === 0 ? (
                  <span className="text-xs text-slate-400">暂未检出个人敏感身份信息</span>
                ) : (
                  summary.pii_entity_breakdown.map((p) => (
                    <span
                      key={p.entity}
                      className="rounded-full bg-rose-50/90 px-3 py-1 text-xs font-semibold text-rose-800 ring-1 ring-rose-200/80"
                    >
                      {formatPiiEntityName(p.entity)}：{p.count} 次
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Recent Traces Table */}
        <div className="card-soft rounded-3xl p-6">
          <div className="mb-4 flex items-center justify-between">
            <h3 className="text-base font-bold text-slate-900">近期咨询执行记录</h3>
            <span className="text-xs text-slate-400 tabular-nums">最近 {summary.recent_traces.length} 条记录</span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200/70 text-xs text-slate-500">
                  <th className="py-3 pr-4 font-semibold">咨询类型</th>
                  <th className="py-3 pr-4 font-semibold">分析引擎</th>
                  <th className="py-3 pr-4 font-semibold">调用工具</th>
                  <th className="py-3 pr-4 font-semibold">隐私保护</th>
                  <th className="py-3 pr-4 font-semibold">响应耗时</th>
                  <th className="py-3 text-right font-semibold">操作</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100/80">
                {summary.recent_traces.map((rt) => (
                  <tr key={rt.trace_id} className="transition hover:bg-white/60">
                    <td className="py-3.5 pr-4">
                      <span className="rounded-full bg-indigo-50/90 px-3 py-1 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200/70">
                        {formatIntentLabel(rt.intent_type)}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 text-slate-700">
                      <span>{formatEngineLabel(rt.engine_mode)}</span>
                      {rt.hitl_interrupted && (
                        <span className="ml-2 rounded-full bg-amber-100/90 px-2.5 py-0.5 text-xs font-semibold text-amber-900">
                          待确认
                        </span>
                      )}
                      {rt.hitl_resumed_from && (
                        <span className="ml-2 rounded-full bg-emerald-100/90 px-2.5 py-0.5 text-xs font-semibold text-emerald-900">
                          已确认恢复
                        </span>
                      )}
                    </td>
                    <td className="py-3.5 pr-4 text-slate-600 tabular-nums">{rt.tool_count} 项</td>
                    <td className="py-3.5 pr-4 font-medium text-rose-700 tabular-nums">
                      {rt.pii_masked > 0 ? `脱敏 ${rt.pii_masked} 处` : "无敏感词"}
                    </td>
                    <td className="py-3.5 pr-4 font-medium text-slate-800 tabular-nums">
                      {formatDuration(rt.total_latency_ms) || `${rt.total_latency_ms} ms`}
                    </td>
                    <td className="py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onInspectTrace(rt.trace_id)}
                        className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold text-slate-700 ring-1 ring-slate-200/70 transition hover:bg-indigo-50 hover:text-indigo-800"
                      >
                        <Eye className="h-3.5 w-3.5" />
                        回放溯源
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

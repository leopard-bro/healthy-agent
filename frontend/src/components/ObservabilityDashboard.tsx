/** Component C05: Production Observability, Telemetry & Prometheus /metrics Console (P2-1) */
import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  BarChart3,
  Clock,
  Eye,
  Gauge,
  Lock,
  PauseCircle,
  RefreshCw,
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
import type { ObservabilitySummary } from "../services/types";

interface Props {
  onInspectTrace: (traceId: string) => void;
}

const INTENT_COLORS = ["#1B365D", "#0D9488", "#4F46E5", "#D97706", "#E11D48", "#64748B"];

export const ObservabilityDashboard: React.FC<Props> = ({ onInspectTrace }) => {
  const [summary, setSummary] = useState<ObservabilitySummary | null>(null);
  const [promText, setPromText] = useState<string>("");
  const [showProm, setShowProm] = useState(false);
  const [loading, setLoading] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [sum, prom] = await Promise.all([
        apiClient.getObservabilitySummary(),
        apiClient.getPrometheusMetricsText().catch(() => ""),
      ]);
      setSummary(sum);
      setPromText(prom);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData().catch(() => {});
  }, [loadData]);

  if (!summary) {
    return (
      <div className="flex h-full items-center justify-center bg-slate-50 text-sm text-slate-400">
        正在加载实时可观测性监控指标...
      </div>
    );
  }

  const { kpis, checkpointer } = summary;

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-slate-50/70 p-5">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#1B365D]">
            <Gauge className="h-5 w-5 text-teal-700" />
            生产级可观测性、轨迹瀑布与 Prometheus 监控台（P2）
          </h2>
          <p className="text-xs text-slate-500">
            实时采集 FastAPI 延迟直方图、LangGraph 节点 Span 耗时、两层 PII 拦截统计与 Checkpointer 持久化状态
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowProm((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <Terminal className="h-3.5 w-3.5 text-indigo-700" />
            {showProm ? "收起 Prometheus /metrics" : "查看 Prometheus /metrics"}
          </button>
          <button
            type="button"
            onClick={() => loadData()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1B365D] px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#142947] disabled:opacity-60"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
            刷新指标
          </button>
        </div>
      </div>

      {/* KPI Cards Row */}
      <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>全链路执行轨迹 / 延迟</span>
            <Clock className="h-4 w-4 text-[#1B365D]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-[#1B365D]">{kpis.total_traces}</span>
            <span className="text-xs text-slate-500">次编排</span>
          </div>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            Avg {kpis.avg_turn_latency_ms}ms · P95 {kpis.p95_turn_latency_ms}ms
          </p>
        </div>

        <div className="rounded-xl border border-rose-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>两层 PII 隐私拦截</span>
            <Lock className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-rose-700">{kpis.total_pii_masked}</span>
            <span className="text-xs text-slate-500">个敏感实体已脱敏</span>
          </div>
          <p className="mt-1 text-[11px] text-slate-500">
            覆盖类型：{summary.pii_entity_breakdown.slice(0, 3).map((e) => e.entity).join(", ") || "暂无命中"}
          </p>
        </div>

        <div className="rounded-xl border border-amber-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>HITL 断点 &amp; Checkpointer</span>
            <PauseCircle className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-amber-700">
              {kpis.hitl_interrupts} / {kpis.hitl_resumes}
            </span>
            <span className="text-xs text-slate-500">挂起 / 恢复</span>
          </div>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            DB 持久化线程 {checkpointer.persisted_threads} · 当前挂起 {checkpointer.interrupted_threads}
          </p>
        </div>

        <div className="rounded-xl border border-emerald-200/80 bg-white p-4 shadow-sm">
          <div className="flex items-center justify-between text-xs font-semibold text-slate-500">
            <span>安全护栏与网关限流</span>
            <ShieldCheck className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-extrabold text-emerald-700">{kpis.http_requests_since_boot}</span>
            <span className="text-xs text-slate-500">次 HTTP 请求</span>
          </div>
          <p className="mt-1 font-mono text-[11px] text-slate-500">
            护栏改写 {kpis.total_guardrail_rewrites} · 429 限流 {kpis.rate_limit_blocked} · Uptime {summary.uptime_seconds}s
          </p>
        </div>
      </div>

      {/* Collapsible Live Prometheus /metrics Exposition */}
      {showProm && (
        <div className="mb-4 rounded-xl border border-indigo-200 bg-slate-950 p-4 text-emerald-300 shadow-sm">
          <div className="mb-2 flex items-center justify-between text-xs text-slate-300">
            <span className="font-mono font-bold">GET /metrics (Prometheus 0.0.4 Text Exposition)</span>
            <span className="font-mono text-[10px] text-emerald-400">Live Scrape Ready</span>
          </div>
          <pre className="clinical-scroll max-h-60 overflow-auto font-mono text-[11px] leading-relaxed">
            {promText || "# 暂无指标输出"}
          </pre>
        </div>
      )}

      {/* Charts Grid */}
      <div className="mb-4 grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Tool Call Count & Latency Chart */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-7">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
              <BarChart3 className="h-4 w-4 text-indigo-700" />
              微内核 &amp; FastMCP 工具调用频次统计
            </h3>
            <span className="font-mono text-[10px] text-slate-400">SQLite/PG ToolConfig 持久化计数</span>
          </div>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.tool_metrics} margin={{ top: 6, right: 12, left: -12, bottom: 20 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="tool_name"
                  tick={{ fontSize: 10, fill: "#475569" }}
                  angle={-15}
                  textAnchor="end"
                  interval={0}
                />
                <YAxis tick={{ fontSize: 10, fill: "#475569" }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{ fontSize: 11, borderRadius: 8 }}
                  formatter={(value: number, name: string) => [
                    name === "call_count" ? `${value} 次` : `${value} ms`,
                    name === "call_count" ? "累计调用" : "平均耗时",
                  ]}
                />
                <Bar dataKey="call_count" fill="#1B365D" radius={[4, 4, 0, 0]} name="call_count" />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Intent Distribution + PII Entity Breakdown */}
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm xl:col-span-5">
          <div className="mb-3 flex items-center justify-between">
            <h3 className="flex items-center gap-1.5 text-xs font-bold text-[#1B365D]">
              <Activity className="h-4 w-4 text-teal-700" />
              意图分布与 PII 实体脱敏构成
            </h3>
          </div>
          {summary.intent_distribution.length > 0 ? (
            <div className="h-40 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={summary.intent_distribution}
                  layout="vertical"
                  margin={{ top: 0, right: 16, left: 10, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                  <XAxis type="number" tick={{ fontSize: 10, fill: "#475569" }} allowDecimals={false} />
                  <YAxis type="category" dataKey="name" width={115} tick={{ fontSize: 10, fill: "#334155" }} />
                  <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8 }} />
                  <Bar dataKey="value" radius={[0, 4, 4, 0]} name="次数">
                    {summary.intent_distribution.map((entry, idx) => (
                      <Cell key={entry.name} fill={INTENT_COLORS[idx % INTENT_COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="py-6 text-center text-xs text-slate-400">暂无意图轨迹记录</p>
          )}

          <div className="mt-3 border-t border-slate-100 pt-2.5">
            <p className="mb-1.5 text-[11px] font-semibold text-slate-500">已拦截 PII 敏感实体分布：</p>
            <div className="flex flex-wrap gap-1.5">
              {summary.pii_entity_breakdown.length === 0 ? (
                <span className="text-[11px] text-slate-400">当前会话尚未命中明文敏感实体</span>
              ) : (
                summary.pii_entity_breakdown.map((p) => (
                  <span
                    key={p.entity}
                    className="rounded-md bg-rose-50 px-2 py-0.5 font-mono text-[10.5px] font-semibold text-rose-800 ring-1 ring-rose-200"
                  >
                    {p.entity}: {p.count}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Recent Execution Traces Audit Table */}
      <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="mb-3 flex items-center justify-between">
          <h3 className="text-xs font-bold text-[#1B365D]">最近执行轨迹与 Span 瀑布审计日志（点击一键回放）</h3>
          <span className="font-mono text-[10px] text-slate-400">最新 {summary.recent_traces.length} 条</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] text-slate-500">
                <th className="py-2 pr-3 font-semibold">Trace ID</th>
                <th className="py-2 pr-3 font-semibold">患者</th>
                <th className="py-2 pr-3 font-semibold">意图类型</th>
                <th className="py-2 pr-3 font-semibold">引擎 / HITL</th>
                <th className="py-2 pr-3 font-semibold">工具 / Spans</th>
                <th className="py-2 pr-3 font-semibold">PII 脱敏</th>
                <th className="py-2 pr-3 font-semibold">总耗时</th>
                <th className="py-2 text-right font-semibold">操作</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {summary.recent_traces.map((rt) => (
                <tr key={rt.trace_id} className="hover:bg-slate-50/80">
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-700">{rt.trace_id}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">{rt.patient_id}</td>
                  <td className="py-2 pr-3">
                    <span className="rounded bg-teal-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-teal-800">
                      {rt.intent_type}
                    </span>
                  </td>
                  <td className="py-2 pr-3 text-[11px]">
                    <span className="font-mono text-slate-700">{rt.engine_mode}</span>
                    {rt.hitl_interrupted && (
                      <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[9.5px] font-bold text-amber-900">
                        HITL挂起
                      </span>
                    )}
                    {rt.hitl_resumed_from && (
                      <span className="ml-1.5 rounded bg-teal-100 px-1.5 py-0.5 text-[9.5px] font-bold text-teal-900">
                        已恢复
                      </span>
                    )}
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-slate-600">
                    {rt.tool_count} tools / {rt.node_spans.length} spans
                  </td>
                  <td className="py-2 pr-3 font-mono text-[11px] text-rose-700">{rt.pii_masked}</td>
                  <td className="py-2 pr-3 font-mono text-[11px] font-semibold text-slate-800">
                    {rt.total_latency_ms} ms
                  </td>
                  <td className="py-2 text-right">
                    <button
                      type="button"
                      onClick={() => onInspectTrace(rt.trace_id)}
                      className="inline-flex items-center gap-1 rounded-md bg-slate-100 px-2 py-1 text-[11px] font-semibold text-[#1B365D] hover:bg-slate-200"
                    >
                      <Eye className="h-3 w-3" />
                      瀑布溯源
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

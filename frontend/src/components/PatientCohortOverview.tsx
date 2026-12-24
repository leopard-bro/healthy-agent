/** Clinician Cohort Follow-Up Overview — Notion-Inspired Dual-View Clinical Triage Database + Instant Search */
import React, { useEffect, useMemo, useState } from "react";
import { Activity, FileText, LayoutGrid, List, MessageSquare, RefreshCw, Search } from "lucide-react";
import { apiClient } from "../services/apiClient";
import type { ChatSessionItem, HealthReportItem, PatientSummary, VitalPoint } from "../services/types";
import {
  evaluateBpStatus,
  evaluateGlucoseStatus,
  evaluateSleepStatus,
  formatBpPair,
  formatGlucose,
  formatSleepHours,
} from "../utils/humanize";
import { MiniSparkline, SkeletonCohortList } from "./ui/HealthVisuals";

interface Props {
  patients: PatientSummary[];
  onOpenPatientTab: (patientId: string, tab: "chat" | "vitals" | "reports") => void;
}

interface PatientCohortMetrics {
  patient: PatientSummary;
  avgSbp: number;
  avgDbp: number;
  avgGlu: number;
  avgSleep: number;
  sbpSeries: number[];
  reportCount: number;
  latestScore: number | null;
  interruptedSessions: number;
  riskRank: number; // 2=HIGH, 1=MEDIUM, 0=LOW
  riskFlags: string[];
}

type RiskFilter = "ALL" | "HIGH" | "MEDIUM" | "LOW";
type ViewMode = "table" | "cards";

export const PatientCohortOverview: React.FC<Props> = ({ patients, onOpenPatientTab }) => {
  const [rows, setRows] = useState<PatientCohortMetrics[]>([]);
  const [loading, setLoading] = useState(false);
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("ALL");
  const [viewMode, setViewMode] = useState<ViewMode>("table");
  const [searchQuery, setSearchQuery] = useState("");

  const loadCohort = async () => {
    if (patients.length === 0) return;
    setLoading(true);
    try {
      const aggregated = await Promise.all(
        patients.map(async (p) => {
          const [vitals, reports, sessions]: [VitalPoint[], HealthReportItem[], ChatSessionItem[]] =
            await Promise.all([
              apiClient.getVitals(p.id, 14).catch(() => []),
              apiClient.listReports(p.id).catch(() => []),
              apiClient.listSessions(p.id).catch(() => []),
            ]);

          const avgSbp = vitals.length
            ? vitals.reduce((a, b) => a + b.systolic_bp, 0) / vitals.length
            : NaN;
          const avgDbp = vitals.length
            ? vitals.reduce((a, b) => a + b.diastolic_bp, 0) / vitals.length
            : NaN;
          const avgGlu = vitals.length
            ? vitals.reduce((a, b) => a + b.fasting_glucose, 0) / vitals.length
            : NaN;
          const avgSleep = vitals.length
            ? vitals.reduce((a, b) => a + b.sleep_hours, 0) / vitals.length
            : NaN;

          const interruptedSessions = sessions.filter((s) => s.is_interrupted).length;

          const riskFlags: string[] = [];
          let riskRank = 0;
          if (Number.isFinite(avgSbp) && (avgSbp >= 140 || avgDbp >= 90)) {
            riskFlags.push("14天血压均值偏高");
            riskRank = Math.max(riskRank, 2);
          } else if (Number.isFinite(avgSbp) && (avgSbp >= 130 || avgDbp >= 85)) {
            riskFlags.push("血压略偏高");
            riskRank = Math.max(riskRank, 1);
          }
          if (Number.isFinite(avgGlu) && avgGlu > 7.0) {
            riskFlags.push("空腹血糖偏高");
            riskRank = Math.max(riskRank, 2);
          }
          if (Number.isFinite(avgSleep) && avgSleep < 6.0) {
            riskFlags.push("夜间睡眠明显不足");
            riskRank = Math.max(riskRank, 1);
          }
          if (interruptedSessions > 0) {
            riskFlags.push(`${interruptedSessions} 个待人工复核会话`);
            riskRank = Math.max(riskRank, 2);
          }

          return {
            patient: p,
            avgSbp,
            avgDbp,
            avgGlu,
            avgSleep,
            sbpSeries: vitals.map((v) => v.systolic_bp),
            reportCount: reports.length,
            latestScore: reports[0]?.health_score ?? null,
            interruptedSessions,
            riskRank,
            riskFlags,
          };
        })
      );

      aggregated.sort((a, b) => b.riskRank - a.riskRank || b.interruptedSessions - a.interruptedSessions);
      setRows(aggregated);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadCohort().catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patients]);

  const kpis = useMemo(() => {
    const highRisk = rows.filter((r) => r.riskRank >= 2).length;
    const mediumRisk = rows.filter((r) => r.riskRank === 1).length;
    const lowRisk = rows.filter((r) => r.riskRank === 0).length;
    const interrupted = rows.reduce((acc, r) => acc + r.interruptedSessions, 0);
    const totalReports = rows.reduce((acc, r) => acc + r.reportCount, 0);
    return { total: patients.length, highRisk, mediumRisk, lowRisk, interrupted, totalReports };
  }, [patients.length, rows]);

  const filteredRows = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return rows.filter((r) => {
      if (riskFilter === "HIGH" && r.riskRank < 2) return false;
      if (riskFilter === "MEDIUM" && r.riskRank !== 1) return false;
      if (riskFilter === "LOW" && r.riskRank !== 0) return false;
      if (!q) return true;
      const hay = [
        r.patient.name,
        ...r.patient.conditions,
        ...r.patient.allergies,
        r.patient.baseline_notes,
      ]
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [rows, riskFilter, searchQuery]);

  const getRiskMeta = (riskRank: number) =>
    riskRank >= 2
      ? {
          label: "重点随访",
          cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20",
          borderCls: "border-l-[3px] border-l-[#DC2626]",
          sparkColor: "#DC2626",
        }
      : riskRank === 1
      ? {
          label: "常规关注",
          cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20",
          borderCls: "border-l-[3px] border-l-[#B45309]",
          sparkColor: "#B45309",
        }
      : {
          label: "控制平稳",
          cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20",
          borderCls: "border-l-[3px] border-l-[#15803D]",
          sparkColor: "#1E4E79",
        };

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-[#F8FAFC] p-6 lg:p-8">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Quiet Editorial Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#0F172A]">签约慢病患者随访总览</h2>
            <p className="mt-1 text-sm text-[#475569]">
              基于近 14 天居家体征自动进行风险分层排序，优先处理指标超标与待人工复核患者
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => loadCohort()}
            className="surface-card inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9] disabled:opacity-60"
          >
            <RefreshCw
              className={`h-4 w-4 text-[#64748B] ${loading ? "animate-spin" : ""}`}
              strokeWidth={1.5}
            />
            <span>刷新队列</span>
          </button>
        </div>

        {/* 4 Pure-Number KPI Cards */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="surface-card rounded-xl p-5">
            <div className="text-xs font-medium text-[#64748B]">签约管理患者</div>
            <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
              {kpis.total}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">位</span>
            </div>
            <p className="mt-3 text-xs text-[#475569]">全部已接入近 14 天居家监测</p>
          </div>

          <div className="surface-card rounded-xl p-5">
            <div className="text-xs font-medium text-[#64748B]">重点关注人群</div>
            <div
              className={`mt-3 font-mono text-3xl font-medium leading-none tabular-nums ${
                kpis.highRisk > 0 ? "text-[#DC2626]" : "text-[#0F172A]"
              }`}
            >
              {kpis.highRisk}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">位</span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
              占队列 {kpis.total > 0 ? Math.round((kpis.highRisk / kpis.total) * 100) : 0}% · 需优先随访
            </p>
          </div>

          <div className="surface-card rounded-xl p-5">
            <div className="text-xs font-medium text-[#64748B]">待人工复核会话</div>
            <div
              className={`mt-3 font-mono text-3xl font-medium leading-none tabular-nums ${
                kpis.interrupted > 0 ? "text-[#B45309]" : "text-[#0F172A]"
              }`}
            >
              {kpis.interrupted}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">个</span>
            </div>
            <p className="mt-3 text-xs text-[#475569]">高危用药冲突或信息澄清挂起</p>
          </div>

          <div className="surface-card rounded-xl p-5">
            <div className="text-xs font-medium text-[#64748B]">已归档评估报告</div>
            <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
              {kpis.totalReports}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">份</span>
            </div>
            <p className="mt-3 text-xs text-[#475569]">可供门诊复诊对照查阅</p>
          </div>
        </div>

        {/* Notion-Inspired Clinical Triage Database Controls */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <div className="inline-flex flex-wrap items-center rounded-lg bg-[#E2E8F0] p-1">
                {(
                  [
                    { id: "ALL", label: "全部", count: rows.length },
                    { id: "HIGH", label: "重点随访", count: kpis.highRisk },
                    { id: "MEDIUM", label: "常规关注", count: kpis.mediumRisk },
                    { id: "LOW", label: "控制平稳", count: kpis.lowRisk },
                  ] as { id: RiskFilter; label: string; count: number }[]
                ).map((tab) => {
                  const active = riskFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setRiskFilter(tab.id)}
                      className={`h-7 rounded-md px-3 text-xs font-medium tabular-nums transition-colors duration-150 ${
                        active
                          ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                          : "text-[#475569] hover:text-[#0F172A]"
                      }`}
                    >
                      {tab.label} <span className="font-mono text-[#64748B]">{tab.count}</span>
                    </button>
                  );
                })}
              </div>

              {/* Instant Patient Search */}
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[#64748B]"
                  strokeWidth={1.5}
                />
                <input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="检索患者姓名或病种"
                  className="surface-card h-9 w-56 rounded-lg pl-8 pr-3 text-xs text-[#0F172A] outline-none placeholder:text-[#64748B] focus:ring-2 focus:ring-[#1E4E79]/20"
                />
              </div>
            </div>

            {/* Dual View Toggle (Compact Table vs Detailed Cards) */}
            <div className="inline-flex items-center rounded-lg bg-[#E2E8F0] p-1">
              <button
                type="button"
                onClick={() => setViewMode("table")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150 ${
                  viewMode === "table"
                    ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <List className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>列表</span>
              </button>
              <button
                type="button"
                onClick={() => setViewMode("cards")}
                className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors duration-150 ${
                  viewMode === "cards"
                    ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                    : "text-[#475569] hover:text-[#0F172A]"
                }`}
              >
                <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>卡片</span>
              </button>
            </div>
          </div>

          {loading && rows.length === 0 ? (
            <SkeletonCohortList />
          ) : filteredRows.length === 0 ? (
            <div className="surface-card rounded-xl p-10 text-center text-sm text-[#64748B]">
              当前筛选条件下暂无匹配患者记录
            </div>
          ) : viewMode === "table" ? (
            /* ==================== NOTION-STYLE COMPACT TRIAGE TABLE ==================== */
            <div className="surface-card animate-fade-rise overflow-hidden rounded-xl">
              <div className="clinical-scroll overflow-x-auto">
                <table className="w-full min-w-[820px] border-collapse text-left text-sm">
                  <thead className="border-b border-[rgba(15,23,42,0.08)] bg-[#F8FAFC] text-xs text-[#475569]">
                    <tr>
                      <th className="whitespace-nowrap px-4 py-3 font-medium">患者与诊断</th>
                      <th className="whitespace-nowrap px-3.5 py-3 font-medium">风险分层</th>
                      <th className="whitespace-nowrap px-3.5 py-3 font-medium">14 天血压趋势</th>
                      <th className="whitespace-nowrap px-3.5 py-3 font-medium">空腹血糖</th>
                      <th className="whitespace-nowrap px-3.5 py-3 font-medium">夜间睡眠</th>
                      <th className="whitespace-nowrap px-3.5 py-3 font-medium">最新评分</th>
                      <th className="whitespace-nowrap px-4 py-3 text-right font-medium">随访操作</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[rgba(15,23,42,0.06)] bg-[#FFFFFF]">
                    {filteredRows.map((item) => {
                      const { patient } = item;
                      const bpSt = evaluateBpStatus(item.avgSbp, item.avgDbp);
                      const gluSt = evaluateGlucoseStatus(item.avgGlu);
                      const slpSt = evaluateSleepStatus(item.avgSleep);
                      const riskMeta = getRiskMeta(item.riskRank);
                      return (
                        <tr
                          key={patient.id}
                          className="transition-colors duration-150 hover:bg-[#F8FAFC]"
                        >
                          <td className="min-w-[190px] px-4 py-3.5">
                            <div className="flex items-center gap-2 whitespace-nowrap">
                              <span className="font-medium text-[#0F172A]">{patient.name}</span>
                              <span className="font-mono text-xs text-[#64748B] tabular-nums">
                                {patient.gender} · {patient.age}岁
                              </span>
                              {item.interruptedSessions > 0 && (
                                <span className="rounded border border-[#B45309]/25 bg-[#FFFBEB] px-1.5 py-0.5 font-mono text-[11px] font-medium text-[#B45309] tabular-nums">
                                  {item.interruptedSessions} 待确认
                                </span>
                              )}
                            </div>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-xs text-[#475569]">
                              {patient.conditions.map((c) => (
                                <span
                                  key={c}
                                  className="whitespace-nowrap rounded border border-[rgba(15,23,42,0.08)] bg-[#F1F5F9] px-1.5 py-0.5 text-[11px] text-[#475569]"
                                >
                                  {c}
                                </span>
                              ))}
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-3.5">
                            <span className={`inline-block rounded px-2 py-0.5 text-xs font-medium ${riskMeta.cls}`}>
                              {riskMeta.label}
                            </span>
                            {item.riskFlags.length > 0 && (
                              <div
                                className="mt-1 max-w-[140px] truncate text-[11px] text-[#64748B]"
                                title={item.riskFlags.join("；")}
                              >
                                {item.riskFlags[0]}
                              </div>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-3.5">
                            <div className="flex items-center gap-3">
                              <div>
                                <div className="inline-flex items-center gap-1.5 font-mono text-sm font-medium text-[#0F172A] tabular-nums">
                                  <span className={`h-1.5 w-1.5 rounded-full ${bpSt.dotCls}`} />
                                  <span>{formatBpPair(item.avgSbp, item.avgDbp)}</span>
                                </div>
                                <div className="font-mono text-[11px] text-[#64748B]">mmHg</div>
                              </div>
                              <MiniSparkline
                                values={item.sbpSeries}
                                threshold={140}
                                color={riskMeta.sparkColor}
                                width={72}
                                height={24}
                              />
                            </div>
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-3.5">
                            <div className="inline-flex items-center gap-1.5 font-mono text-sm font-medium text-[#0F172A] tabular-nums">
                              <span className={`h-1.5 w-1.5 rounded-full ${gluSt.dotCls}`} />
                              <span>{formatGlucose(item.avgGlu)}</span>
                            </div>
                            <div className="text-[11px] text-[#64748B]">{gluSt.label}</div>
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-3.5">
                            <div className="inline-flex items-center gap-1.5 font-mono text-sm font-medium text-[#0F172A] tabular-nums">
                              <span className={`h-1.5 w-1.5 rounded-full ${slpSt.dotCls}`} />
                              <span>{formatSleepHours(item.avgSleep)} h</span>
                            </div>
                            <div className="text-[11px] text-[#64748B]">{slpSt.label}</div>
                          </td>

                          <td className="whitespace-nowrap px-3.5 py-3.5 font-mono text-sm font-medium text-[#0F172A] tabular-nums">
                            {item.latestScore !== null ? (
                              <>
                                {Math.round(item.latestScore)}
                                <span className="ml-1 font-sans text-xs font-normal text-[#64748B]">分</span>
                              </>
                            ) : (
                              <span className="font-sans text-xs font-normal text-[#64748B]">暂无</span>
                            )}
                          </td>

                          <td className="whitespace-nowrap px-4 py-3.5 text-right">
                            <div className="inline-flex items-center gap-1.5">
                              <button
                                type="button"
                                onClick={() => onOpenPatientTab(patient.id, "chat")}
                                className="inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md bg-[#1E4E79] px-2.5 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#173D60] active:scale-[0.98]"
                              >
                                <MessageSquare className="h-3.5 w-3.5 shrink-0" strokeWidth={1.5} />
                                <span>临床问诊</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenPatientTab(patient.id, "vitals")}
                                className="surface-card inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9]"
                              >
                                <Activity className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.5} />
                                <span>体征</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => onOpenPatientTab(patient.id, "reports")}
                                className="surface-card inline-flex h-7 shrink-0 items-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9]"
                                title="查看评估报告"
                              >
                                <FileText className="h-3.5 w-3.5 shrink-0 text-[#64748B]" strokeWidth={1.5} />
                                <span className="tabular-nums">{item.reportCount}</span>
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            /* ==================== DETAILED CLINICAL CARD VIEW ==================== */
            <div className="space-y-4">
              {filteredRows.map((item) => {
                const { patient } = item;
                const bpSt = evaluateBpStatus(item.avgSbp, item.avgDbp);
                const gluSt = evaluateGlucoseStatus(item.avgGlu);
                const slpSt = evaluateSleepStatus(item.avgSleep);
                const riskMeta = getRiskMeta(item.riskRank);

                return (
                  <div
                    key={patient.id}
                    className={`surface-card animate-fade-rise rounded-xl p-5 ${riskMeta.borderCls}`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="text-base font-semibold text-[#0F172A]">{patient.name}</h4>
                          <span className="font-mono text-xs text-[#64748B] tabular-nums">
                            {patient.gender} · {patient.age}岁
                          </span>
                          <span className={`rounded px-2 py-0.5 text-xs font-medium ${riskMeta.cls}`}>
                            {riskMeta.label}
                          </span>
                          {item.interruptedSessions > 0 && (
                            <span className="rounded border border-[#B45309]/25 bg-[#FFFBEB] px-2 py-0.5 font-mono text-xs font-medium text-[#B45309] tabular-nums">
                              {item.interruptedSessions} 个待确认
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-[#475569]">
                          {patient.conditions.map((c) => (
                            <span
                              key={c}
                              className="rounded border border-[rgba(15,23,42,0.08)] bg-[#F1F5F9] px-2 py-0.5 text-[#0F172A]"
                            >
                              {c}
                            </span>
                          ))}
                          <span className="text-[#64748B]">
                            过敏史：{patient.allergies.join("、") || "无已知过敏"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onOpenPatientTab(patient.id, "chat")}
                          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#1E4E79] px-3 text-xs font-medium text-white transition-[background-color,transform] duration-150 hover:bg-[#173D60] active:scale-[0.98]"
                        >
                          <MessageSquare className="h-3.5 w-3.5" strokeWidth={1.5} />
                          <span>临床问诊</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPatientTab(patient.id, "vitals")}
                          className="surface-card inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9]"
                        >
                          <Activity className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                          <span>体征曲线</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPatientTab(patient.id, "reports")}
                          className="surface-card inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9]"
                        >
                          <FileText className="h-3.5 w-3.5 text-[#64748B]" strokeWidth={1.5} />
                          <span className="tabular-nums">评估报告 ({item.reportCount})</span>
                        </button>
                      </div>
                    </div>

                    <div className="mt-4 grid grid-cols-1 gap-4 border-t border-[rgba(15,23,42,0.08)] pt-4 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="flex items-end justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
                            <span className={`h-1.5 w-1.5 rounded-full ${bpSt.dotCls}`} />
                            <span>14 天平均血压</span>
                          </div>
                          <div className="mt-1 font-mono text-lg font-medium text-[#0F172A] tabular-nums">
                            {formatBpPair(item.avgSbp, item.avgDbp)}
                            <span className="ml-1 font-sans text-xs font-normal text-[#64748B]">mmHg</span>
                          </div>
                        </div>
                        <MiniSparkline
                          values={item.sbpSeries}
                          threshold={140}
                          color={riskMeta.sparkColor}
                          width={88}
                          height={28}
                        />
                      </div>

                      <div>
                        <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
                          <span className={`h-1.5 w-1.5 rounded-full ${gluSt.dotCls}`} />
                          <span>平均空腹血糖 · {gluSt.label}</span>
                        </div>
                        <div className="mt-1 font-mono text-lg font-medium text-[#0F172A] tabular-nums">
                          {formatGlucose(item.avgGlu)}
                          <span className="ml-1 font-sans text-xs font-normal text-[#64748B]">mmol/L</span>
                        </div>
                      </div>

                      <div>
                        <div className="flex items-center gap-1.5 text-xs text-[#64748B]">
                          <span className={`h-1.5 w-1.5 rounded-full ${slpSt.dotCls}`} />
                          <span>平均夜间睡眠 · {slpSt.label}</span>
                        </div>
                        <div className="mt-1 font-mono text-lg font-medium text-[#0F172A] tabular-nums">
                          {formatSleepHours(item.avgSleep)}
                          <span className="ml-1 font-sans text-xs font-normal text-[#64748B]">小时</span>
                        </div>
                      </div>

                      <div>
                        <div className="text-xs text-[#64748B]">在服方案与最新评分</div>
                        <div className="mt-1 flex items-baseline gap-3 font-mono text-lg font-medium text-[#0F172A] tabular-nums">
                          <span>
                            {patient.medications.length}
                            <span className="ml-1 font-sans text-xs font-normal text-[#64748B]">种药</span>
                          </span>
                          <span className="text-xs font-normal text-[#64748B]">·</span>
                          <span>
                            {item.latestScore !== null ? (
                              <>
                                {Math.round(item.latestScore)}
                                <span className="ml-1 font-sans text-xs font-normal text-[#64748B]">分</span>
                              </>
                            ) : (
                              <span className="font-sans text-xs font-normal text-[#64748B]">暂无报告</span>
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(15,23,42,0.06)] pt-3 text-xs">
                      <p className="text-[#475569]">{patient.baseline_notes}</p>
                      {item.riskFlags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.riskFlags.map((flag) => (
                            <span
                              key={flag}
                              className="rounded border border-[#DC2626]/20 bg-[#FEF2F2] px-2 py-0.5 text-[#DC2626]"
                            >
                              {flag}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

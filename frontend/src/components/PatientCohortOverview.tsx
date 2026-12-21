/** Clinician Cohort Follow-Up Overview — Risk Filter Pills, Sparklines, Score Rings & Left Accent Bars */
import React, { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertCircle,
  FileText,
  MessageSquare,
  PauseCircle,
  Pill,
  RefreshCw,
  Users,
} from "lucide-react";
import { apiClient } from "../services/apiClient";
import type { ChatSessionItem, HealthReportItem, PatientSummary, VitalPoint } from "../services/types";
import { evaluateBpStatus, evaluateGlucoseStatus, evaluateSleepStatus } from "../utils/humanize";
import { MiniSparkline, ScoreRing, SkeletonCohortList } from "./ui/HealthVisuals";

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
  latestBpText: string;
  reportCount: number;
  latestScore: number | null;
  interruptedSessions: number;
  riskRank: number; // 2=HIGH, 1=MEDIUM, 0=LOW
  riskFlags: string[];
}

type RiskFilter = "ALL" | "HIGH" | "MEDIUM" | "LOW";

export const PatientCohortOverview: React.FC<Props> = ({ patients, onOpenPatientTab }) => {
  const [rows, setRows] = useState<PatientCohortMetrics[]>([]);
  const [loading, setLoading] = useState(false);
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("ALL");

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

          const latest = vitals[vitals.length - 1];
          const interruptedSessions = sessions.filter((s) => s.is_interrupted).length;

          const riskFlags: string[] = [];
          let riskRank = 0;
          if (Number.isFinite(avgSbp) && (avgSbp >= 140 || avgDbp >= 90)) {
            riskFlags.push("近14天血压均值偏高");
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
            latestBpText: latest ? `${latest.systolic_bp}/${latest.diastolic_bp}` : "-",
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
    if (riskFilter === "HIGH") return rows.filter((r) => r.riskRank >= 2);
    if (riskFilter === "MEDIUM") return rows.filter((r) => r.riskRank === 1);
    if (riskFilter === "LOW") return rows.filter((r) => r.riskRank === 0);
    return rows;
  }, [rows, riskFilter]);

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-transparent p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-sky-500 to-blue-700 text-white shadow-md shadow-sky-600/20">
                <Users className="h-5 w-5" />
              </div>
              签约慢病患者随访总览
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              基于近 14 天居家体征自动进行风险分层排序，优先关注指标异常与待复核患者
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={() => loadCohort()}
            className="glass-pill inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200/70 transition hover:bg-white disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 text-sky-600 ${loading ? "animate-spin" : ""}`} />
            刷新队列状态
          </button>
        </div>

        {/* Cohort KPIs */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>签约管理患者</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-sky-500/12 text-sky-600">
                <Users className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {kpis.total}
              <span className="ml-1.5 text-sm font-normal text-slate-400">位</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">全部已接入居家体征连续监测</p>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>重点关注人群</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/12 text-rose-600">
                <AlertCircle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-bold tracking-tight text-rose-700 tabular-nums">
              {kpis.highRisk}
              <span className="ml-1.5 text-sm font-normal text-slate-400">位</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">近 14 天血压/血糖超标或存在风险项</p>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>待人工复核会话</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-amber-500/12 text-amber-600">
                <PauseCircle className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-bold tracking-tight text-amber-700 tabular-nums">
              {kpis.interrupted}
              <span className="ml-1.5 text-sm font-normal text-slate-400">个</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">触发高危用药或信息澄清挂起</p>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-5">
            <div className="flex items-center justify-between text-sm font-medium text-slate-500">
              <span>已归档评估报告</span>
              <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/12 text-emerald-600">
                <FileText className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
              {kpis.totalReports}
              <span className="ml-1.5 text-sm font-normal text-slate-400">份</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">可供门诊复诊对照查阅</p>
          </div>
        </div>

        {/* Stratified Patient Cards with Risk Filter Pills */}
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <h3 className="text-base font-bold text-slate-900">患者风险分层随访清单</h3>
              <span className="text-xs text-slate-500">按风险等级从高到低排列</span>
            </div>

            {/* Interactive Glass Risk Filter Pills */}
            <div className="glass-pill inline-flex flex-wrap items-center gap-1 rounded-2xl p-1 shadow-xs ring-1 ring-slate-200/70">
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
                    className={`rounded-xl px-3 py-1.5 text-xs font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-sky-600 to-blue-600 text-white shadow-sm"
                        : "text-slate-600 hover:bg-white/80 hover:text-slate-900"
                    }`}
                  >
                    {tab.label} ({tab.count})
                  </button>
                );
              })}
            </div>
          </div>

          {loading && rows.length === 0 ? (
            <SkeletonCohortList />
          ) : filteredRows.length === 0 ? (
            <div className="card-soft rounded-3xl p-10 text-center text-sm text-slate-500">
              当前风险筛选条件下暂无患者记录
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-5">
              {filteredRows.map((item) => {
                const { patient } = item;
                const bpSt = evaluateBpStatus(item.avgSbp, item.avgDbp);
                const gluSt = evaluateGlucoseStatus(item.avgGlu);
                const slpSt = evaluateSleepStatus(item.avgSleep);
                const riskPill =
                  item.riskRank >= 2
                    ? {
                        label: "重点随访",
                        cls: "bg-rose-50/90 text-rose-700 ring-rose-200/80",
                        accentBorder: "border-l-4 border-l-rose-500",
                        sparkColor: "#e11d48",
                      }
                    : item.riskRank === 1
                    ? {
                        label: "常规关注",
                        cls: "bg-amber-50/90 text-amber-800 ring-amber-200/80",
                        accentBorder: "border-l-4 border-l-amber-500",
                        sparkColor: "#d97706",
                      }
                    : {
                        label: "控制平稳",
                        cls: "bg-emerald-50/90 text-emerald-700 ring-emerald-200/80",
                        accentBorder: "border-l-4 border-l-emerald-500",
                        sparkColor: "#059669",
                      };

                return (
                  <div
                    key={patient.id}
                    className={`card-soft glass-card-hover animate-fade-slide-up rounded-3xl p-6 ${riskPill.accentBorder}`}
                  >
                    {/* Top Row: Identity + Risk Badge + Actions */}
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <h4 className="text-lg font-bold text-slate-900">{patient.name}</h4>
                          <span className="text-sm text-slate-500">
                            {patient.gender} · {patient.age}岁
                          </span>
                          <span className={`shrink-0 whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-semibold ring-1 ${riskPill.cls}`}>
                            {riskPill.label}
                          </span>
                          {item.interruptedSessions > 0 && (
                            <span className="inline-flex shrink-0 items-center gap-1 whitespace-nowrap rounded-full bg-amber-100/90 px-3 py-0.5 text-xs font-semibold text-amber-900">
                              <PauseCircle className="h-3.5 w-3.5" />
                              {item.interruptedSessions} 个待确认会话
                            </span>
                          )}
                        </div>
                        <div className="mt-2 flex flex-wrap items-center gap-2">
                          {patient.conditions.map((c) => (
                            <span
                              key={c}
                              className="rounded-full bg-sky-50/90 px-3 py-0.5 text-xs font-medium text-sky-800 ring-1 ring-sky-200/80"
                            >
                              {c}
                            </span>
                          ))}
                          <span className="text-xs text-slate-500">
                            过敏史：{patient.allergies.join("、") || "无已知过敏"}
                          </span>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => onOpenPatientTab(patient.id, "chat")}
                          className="inline-flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-sky-600 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-sky-600/20 transition hover:from-sky-700 hover:to-blue-700"
                        >
                          <MessageSquare className="h-4 w-4" />
                          进入临床问诊
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPatientTab(patient.id, "vitals")}
                          className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200/70 transition hover:bg-white"
                        >
                          <Activity className="h-4 w-4 text-sky-600" />
                          体征曲线
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPatientTab(patient.id, "reports")}
                          className="glass-pill inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200/70 transition hover:bg-white"
                        >
                          <FileText className="h-4 w-4 text-sky-600" />
                          评估报告 ({item.reportCount})
                        </button>
                      </div>
                    </div>

                    {/* Middle Row: 4 Clinical Snapshots with Sparkline & Score Ring */}
                    <div className="mt-5 grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
                      <div className="flex flex-col justify-between rounded-2xl border border-white/80 bg-white/60 p-3.5 ring-1 ring-slate-200/50 backdrop-blur-sm">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="truncate">14天血压趋势</span>
                          <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${bpSt.cls}`}>
                            {bpSt.label}
                          </span>
                        </div>
                        <div className="mt-2 flex items-end justify-between gap-2">
                          <div className="text-lg font-bold text-slate-900 tabular-nums">
                            {Number.isFinite(item.avgSbp)
                              ? `${item.avgSbp.toFixed(0)}/${item.avgDbp.toFixed(0)}`
                              : "-"}
                            <span className="ml-1 text-xs font-normal text-slate-400">mmHg</span>
                          </div>
                          <MiniSparkline
                            values={item.sbpSeries}
                            threshold={140}
                            color={riskPill.sparkColor}
                            width={86}
                            height={30}
                          />
                        </div>
                      </div>

                      <div className="flex flex-col justify-between rounded-2xl border border-white/80 bg-white/60 p-3.5 ring-1 ring-slate-200/50 backdrop-blur-sm">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="truncate">平均空腹血糖</span>
                          <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${gluSt.cls}`}>
                            {gluSt.label}
                          </span>
                        </div>
                        <div className="mt-2 text-lg font-bold text-slate-900 tabular-nums">
                          {Number.isFinite(item.avgGlu) ? item.avgGlu.toFixed(2) : "-"}{" "}
                          <span className="text-xs font-normal text-slate-400">mmol/L</span>
                        </div>
                      </div>

                      <div className="flex flex-col justify-between rounded-2xl border border-white/80 bg-white/60 p-3.5 ring-1 ring-slate-200/50 backdrop-blur-sm">
                        <div className="flex items-center justify-between gap-2 text-xs text-slate-500">
                          <span className="truncate">平均夜间睡眠</span>
                          <span className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 font-semibold ${slpSt.cls}`}>
                            {slpSt.label}
                          </span>
                        </div>
                        <div className="mt-2 text-lg font-bold text-slate-900 tabular-nums">
                          {Number.isFinite(item.avgSleep) ? item.avgSleep.toFixed(1) : "-"}{" "}
                          <span className="text-xs font-normal text-slate-400">小时</span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between gap-3 rounded-2xl border border-white/80 bg-white/60 p-3.5 ring-1 ring-slate-200/50 backdrop-blur-sm">
                        <div>
                          <div className="flex items-center gap-1 text-xs text-slate-500">
                            <Pill className="h-3.5 w-3.5 text-rose-500" />
                            <span>在服方案 / 评分</span>
                          </div>
                          <div className="mt-2 text-lg font-bold text-slate-900 tabular-nums">
                            {patient.medications.length} 种药
                          </div>
                          {item.latestScore === null && (
                            <span className="text-xs text-slate-400">暂无报告</span>
                          )}
                        </div>
                        {item.latestScore !== null && (
                          <ScoreRing score={item.latestScore} size={46} strokeWidth={4.5} />
                        )}
                      </div>
                    </div>

                    {/* Footer: Baseline Notes & Clinical Alert Chips */}
                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-200/60 pt-3.5 text-xs">
                      <p className="text-slate-600">{patient.baseline_notes}</p>
                      {item.riskFlags.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {item.riskFlags.map((flag) => (
                            <span
                              key={flag}
                              className="rounded-full bg-rose-50/90 px-2.5 py-0.5 font-medium text-rose-700 ring-1 ring-rose-200/70"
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

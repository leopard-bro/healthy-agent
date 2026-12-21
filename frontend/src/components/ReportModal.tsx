/** Personalized Health Evaluation Reports Center — Glassmorphism Hero & Score Rings */
import React from "react";
import { Calendar, Download, FileText, Info, RefreshCw } from "lucide-react";
import type { RoleTheme, UserRole } from "../config/roleConfig";
import type { HealthReportItem, PatientSummary, ToastItem } from "../services/types";
import { formatShortDate } from "../utils/humanize";
import { MarkdownRenderer } from "./MarkdownRenderer";
import { ScoreRing } from "./ui/HealthVisuals";

interface Props {
  patient: PatientSummary;
  userRole: UserRole;
  theme: RoleTheme;
  reports: HealthReportItem[];
  selectedReportId: string | null;
  onSelectReport: (id: string) => void;
  onGenerateReport: () => Promise<void>;
  onInspectTrace: (traceId: string) => void;
  generating: boolean;
  onNotify?: (toast: Omit<ToastItem, "id">) => void;
}

const RISK_STYLE: Record<string, { label: string; cls: string }> = {
  HIGH: { label: "需重点关注", cls: "bg-rose-50/90 text-rose-700 ring-rose-200/80" },
  MEDIUM: { label: "中度关注", cls: "bg-amber-50/90 text-amber-800 ring-amber-200/80" },
  LOW: { label: "总体平稳", cls: "bg-emerald-50/90 text-emerald-700 ring-emerald-200/80" },
};

export const ReportModal: React.FC<Props> = ({
  patient,
  userRole,
  theme,
  reports,
  selectedReportId,
  onSelectReport,
  onGenerateReport,
  onInspectTrace,
  generating,
  onNotify,
}) => {
  const active = reports.find((r) => r.id === selectedReportId) || reports[0] || null;

  const handleDownload = (rpt: HealthReportItem) => {
    const blob = new Blob([rpt.markdown_content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `健康评估报告-${patient.name}-${rpt.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
    onNotify?.({
      title: "健康报告已导出",
      description: `已下载 ${patient.name} 的近 ${rpt.period_days} 天评估报告`,
      tone: "success",
    });
  };

  return (
    <div className="flex h-full flex-col bg-transparent">
      {/* Frosted Header */}
      <div className="glass-chrome flex flex-wrap items-center justify-between gap-4 border-b border-white/80 px-6 py-4 shadow-[0_1px_12px_rgba(15,23,42,0.03)]">
        <div>
          <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
            <div className={`flex h-9 w-9 items-center justify-center rounded-xl text-white ${theme.logoBg}`}>
              <FileText className="h-5 w-5" />
            </div>
            {userRole === "PATIENT" ? "我的健康评估报告" : `${patient.name} 的门诊随访报告`}
          </h2>
          <p className="mt-0.5 text-sm text-slate-500">
            {userRole === "PATIENT"
              ? "汇总近期体征趋势、在服药物与医学指南建议，方便随时查阅或门诊复查携带"
              : "汇总近 30 天慢病控病达标率、用药风险与循证建议，辅助门诊复查与随访沟通"}
          </p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={onGenerateReport}
          className={`inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${theme.primaryBtn}`}
        >
          <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} />
          {generating ? "正在生成新报告..." : "生成近 30 天评估报告"}
        </button>
      </div>

      <div className="clinical-scroll grid flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-12 xl:overflow-hidden">
        {/* Left Frosted Archive List with Compact Score Rings */}
        <div className="clinical-scroll glass-chrome border-b border-white/80 p-5 xl:col-span-3 xl:overflow-y-auto xl:border-b-0 xl:border-r">
          <p className="mb-3 text-sm font-semibold text-slate-500">历史评估报告（{reports.length} 份）</p>
          {reports.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-300/80 bg-white/50 p-8 text-center backdrop-blur-sm">
              <p className="text-sm font-medium text-slate-600">还没有生成过健康报告</p>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                点击右上角按钮，即可结合近 30 天记录自动生成一份清晰的健康评估总结。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-1">
              {reports.map((r) => {
                const rk = RISK_STYLE[r.risk_level] || RISK_STYLE.MEDIUM;
                const isSel = active?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReport(r.id)}
                    className={`glass-card-hover flex w-full items-center justify-between gap-3 rounded-2xl border p-4 text-left backdrop-blur-md ${
                      isSel
                        ? `${theme.loginCardSelected}`
                        : "border-white/90 bg-white/65 ring-1 ring-slate-200/60 hover:bg-white/90"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[15px] font-bold text-slate-900">
                          近 {r.period_days} 天健康评估
                        </span>
                        <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ${rk.cls}`}>
                          {rk.label}
                        </span>
                      </div>
                      <div className="inline-flex min-w-0 items-center gap-1.5 truncate text-xs text-slate-500">
                        <Calendar className="h-3.5 w-3.5 shrink-0" />
                        {formatShortDate(r.created_at) || "刚刚生成"}
                      </div>
                    </div>
                    <ScoreRing score={r.health_score} riskLevel={r.risk_level} size={52} strokeWidth={5} />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Editorial Glass Preview with Prominent Score Ring Hero */}
        <div className="clinical-scroll p-5 lg:p-7 xl:col-span-9 xl:overflow-y-auto">
          {!active ? (
            <div className="flex h-full items-center justify-center text-base text-slate-400">
              请在左侧选择一份健康报告，或点击右上角立即生成
            </div>
          ) : (
            <div className="card-soft animate-fade-slide-up mx-auto max-w-4xl rounded-3xl p-6 sm:p-8">
              {/* Hero Score Strip */}
              <div className="mb-7 flex flex-wrap items-center justify-between gap-5 rounded-3xl border border-white/90 bg-gradient-to-br from-white/90 via-slate-50/75 to-teal-50/40 p-5 shadow-xs ring-1 ring-slate-200/60">
                <div className="flex items-center gap-5">
                  <ScoreRing
                    score={active.health_score}
                    riskLevel={active.risk_level}
                    size={86}
                    strokeWidth={7}
                    showLabel={true}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2.5">
                      <span className="text-lg font-bold text-slate-900">
                        {patient.name} · 综合健康评分
                      </span>
                      <span
                        className={`shrink-0 whitespace-nowrap rounded-full px-3 py-0.5 text-xs font-semibold ring-1 ${
                          (RISK_STYLE[active.risk_level] || RISK_STYLE.MEDIUM).cls
                        }`}
                      >
                        {(RISK_STYLE[active.risk_level] || RISK_STYLE.MEDIUM).label}
                      </span>
                    </div>
                    <div className="mt-1.5 text-xs text-slate-500">
                      评估周期：近 {active.period_days} 天 · 生成时间：{formatShortDate(active.created_at) || "最新报告"}
                    </div>
                    {active.citations && active.citations.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {active.citations.slice(0, 4).map((c) => (
                          <span
                            key={c}
                            className="rounded-md bg-teal-50/90 px-2 py-0.5 text-xs font-medium text-teal-800 ring-1 ring-teal-200/70"
                          >
                            指南 {c}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  {active.trace_id && (
                    <button
                      type="button"
                      onClick={() => onInspectTrace(active.trace_id!)}
                      className="glass-pill inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200/70 transition hover:bg-white hover:text-teal-800"
                    >
                      <Info className="h-4 w-4" />
                      查看分析依据
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownload(active)}
                    className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-sm font-semibold transition ${theme.primaryBtn}`}
                  >
                    <Download className="h-4 w-4" />
                    {userRole === "PATIENT" ? "导出带去复查" : "导出报告"}
                  </button>
                </div>
              </div>

              <MarkdownRenderer
                content={active.markdown_content}
                onCitationClick={active.trace_id ? () => onInspectTrace(active.trace_id!) : undefined}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

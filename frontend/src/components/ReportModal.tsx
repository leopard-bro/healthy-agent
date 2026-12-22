/** Personalized Health Evaluation Reports Center — Editorial Clinical Sheet & Quiet Archive Rail */
import React from "react";
import { Download, Info, RefreshCw } from "lucide-react";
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
  HIGH: { label: "重点关注", cls: "bg-[#FEF2F2] text-[#DC2626] border border-[#DC2626]/20" },
  MEDIUM: { label: "中度关注", cls: "bg-[#FFFBEB] text-[#B45309] border border-[#B45309]/20" },
  LOW: { label: "总体平稳", cls: "bg-[#F0FDF4] text-[#15803D] border border-[#15803D]/20" },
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
    <div className="flex h-full flex-col bg-[#F7F7F5]">
      {/* Quiet Flat Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] px-6 py-4">
        <div>
          <h2 className="text-xl font-semibold text-[#161918]">
            {userRole === "PATIENT" ? "健康评估报告" : `${patient.name} · 门诊随访报告`}
          </h2>
          <p className="mt-1 text-sm text-[#525856]">
            {userRole === "PATIENT"
              ? "汇总近期体征趋势、在服药物与临床指南建议，便于门诊复查携带"
              : "汇总近 30 天慢病控病达标率、用药风险与循证建议"}
          </p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={onGenerateReport}
          className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-medium transition-[background-color,transform] duration-150 disabled:opacity-50 ${theme.primaryBtn}`}
        >
          <RefreshCw className={`h-4 w-4 ${generating ? "animate-spin" : ""}`} strokeWidth={1.5} />
          <span>{generating ? "正在生成报告" : "生成近 30 天报告"}</span>
        </button>
      </div>

      <div className="clinical-scroll grid flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-12 xl:overflow-hidden">
        {/* Left Quiet Archive Rail */}
        <div className="clinical-scroll border-b border-[rgba(22,25,24,0.08)] bg-[#F3F3F0] p-4 xl:col-span-3 xl:overflow-y-auto xl:border-b-0 xl:border-r">
          <div className="mb-3 flex items-center justify-between px-1 text-xs font-medium text-[#6A716E]">
            <span>历史评估归档</span>
            <span className="font-mono tabular-nums">{reports.length}</span>
          </div>

          {reports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[rgba(22,25,24,0.16)] bg-[#FFFFFF] p-6 text-center">
              <p className="text-sm font-medium text-[#161918]">暂无历史报告</p>
              <p className="mt-1 text-xs leading-5 text-[#6A716E]">
                点击右上角按钮即可基于近 30 天记录生成评估总结。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1">
              {reports.map((r) => {
                const rk = RISK_STYLE[r.risk_level] || RISK_STYLE.MEDIUM;
                const isSel = active?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReport(r.id)}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl border p-4 text-left transition-colors duration-150 ${
                      isSel
                        ? theme.selectedCard
                        : "border-[rgba(22,25,24,0.08)] bg-[#FFFFFF] hover:border-[rgba(22,25,24,0.18)]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-[#161918]">
                          近 {r.period_days} 天健康评估
                        </span>
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${rk.cls}`}>
                          {rk.label}
                        </span>
                      </div>
                      <div className="mt-1.5 font-mono text-xs text-[#6A716E] tabular-nums">
                        {formatShortDate(r.created_at) || "刚刚生成"}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-lg font-medium leading-none text-[#161918] tabular-nums">
                        {Math.round(r.health_score)}
                      </div>
                      <div className="mt-1 text-xs text-[#6A716E]">评分</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Editorial Clinical Report Sheet */}
        <div className="clinical-scroll p-6 lg:p-8 xl:col-span-9 xl:overflow-y-auto">
          {!active ? (
            <div className="flex h-full items-center justify-center text-sm text-[#6A716E]">
              请在左侧选择一份历史报告，或点击右上角生成新报告
            </div>
          ) : (
            <div className="surface-card animate-fade-rise mx-auto max-w-4xl rounded-2xl p-6 sm:p-8">
              {/* Report Score Header — The One Focal Visual Moment */}
              <div className="mb-6 flex flex-wrap items-center justify-between gap-6 border-b border-[rgba(22,25,24,0.08)] pb-6">
                <div className="flex items-center gap-5">
                  <ScoreRing
                    score={active.health_score}
                    riskLevel={active.risk_level}
                    size={80}
                    strokeWidth={6}
                    showLabel={true}
                  />
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="text-lg font-semibold text-[#161918]">
                        {patient.name} · 综合健康评分
                      </h3>
                      <span
                        className={`shrink-0 rounded px-2 py-0.5 text-xs font-medium ${
                          (RISK_STYLE[active.risk_level] || RISK_STYLE.MEDIUM).cls
                        }`}
                      >
                        {(RISK_STYLE[active.risk_level] || RISK_STYLE.MEDIUM).label}
                      </span>
                    </div>
                    <div className="mt-1.5 font-mono text-xs text-[#6A716E] tabular-nums">
                      评估周期：近 {active.period_days} 天 · 生成时间：{formatShortDate(active.created_at) || "最新"}
                    </div>
                    {active.citations && active.citations.length > 0 && (
                      <div className="mt-2.5 flex flex-wrap gap-1.5">
                        {active.citations.slice(0, 5).map((c) => (
                          <span key={c} className="evidence-tick">
                            [{c}]
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {active.trace_id && (
                    <button
                      type="button"
                      onClick={() => onInspectTrace(active.trace_id!)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[rgba(22,25,24,0.12)] bg-[#FFFFFF] px-3 text-sm font-medium text-[#161918] transition-colors duration-150 hover:bg-[#F3F3F0]"
                    >
                      <Info className="h-4 w-4 text-[#6A716E]" strokeWidth={1.5} />
                      <span>分析依据</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownload(active)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-medium transition-[background-color,transform] duration-150 ${theme.primaryBtn}`}
                  >
                    <Download className="h-4 w-4" strokeWidth={1.5} />
                    <span>{userRole === "PATIENT" ? "导出复查报告" : "导出报告"}</span>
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

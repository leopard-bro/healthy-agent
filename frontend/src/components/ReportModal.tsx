/** Personalized Health Evaluation Reports Center — Notion/Claude Editorial Clinical Document & A4 Print Sheet */
import React from "react";
import { Download, Info, Printer, RefreshCw } from "lucide-react";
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

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="print-scroll-reset flex h-full flex-col bg-[#F9F8F4]">
      {/* Quiet Flush Page Header */}
      <div className="no-print flex flex-wrap items-center justify-between gap-4 border-b border-[rgba(26,25,24,0.08)] bg-[#F9F8F4] px-6 py-4">
        <div>
          <h2 className="font-display text-xl font-semibold text-[#1A1918]">
            {userRole === "PATIENT" ? "健康评估报告" : `${patient.name} · 门诊随访报告`}
          </h2>
          <p className="mt-1 text-sm text-[#57544F]">
            {userRole === "PATIENT"
              ? "汇总近期体征趋势、在服药物与临床指南建议，支持纸质打印复查携带"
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

      <div className="print-scroll-reset clinical-scroll grid flex-1 grid-cols-1 overflow-y-auto xl:grid-cols-12 xl:overflow-hidden">
        {/* Left Quiet Warm-Stone Archive Rail */}
        <div className="no-print clinical-scroll border-b border-[rgba(26,25,24,0.08)] bg-[#F2F0EA] p-4 xl:col-span-3 xl:overflow-y-auto xl:border-b-0 xl:border-r">
          <div className="mb-3 flex items-center justify-between px-1 text-xs font-medium text-[#76726B]">
            <span>历史评估归档</span>
            <span className="font-mono tabular-nums">{reports.length}</span>
          </div>

          {reports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-[rgba(26,25,24,0.16)] bg-[#FFFFFF] p-6 text-center">
              <p className="text-sm font-medium text-[#1A1918]">暂无历史报告</p>
              <p className="mt-1 text-xs leading-5 text-[#76726B]">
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
                    className={`flex w-full items-center justify-between gap-3 rounded-xl p-4 text-left transition-[box-shadow,background-color] duration-150 ${
                      isSel
                        ? theme.selectedCard
                        : "surface-card hover:shadow-[0_0_0_1px_rgba(26,25,24,0.16)]"
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-medium text-[#1A1918]">
                          近 {r.period_days} 天健康评估
                        </span>
                        <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-medium ${rk.cls}`}>
                          {rk.label}
                        </span>
                      </div>
                      <div className="mt-1.5 font-mono text-xs text-[#76726B] tabular-nums">
                        {formatShortDate(r.created_at) || "刚刚生成"}
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <div className="font-mono text-lg font-medium leading-none text-[#1A1918] tabular-nums">
                        {Math.round(r.health_score)}
                      </div>
                      <div className="mt-1 text-xs text-[#76726B]">评分</div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Editorial Clinical Document Sheet (760px Measure + A4 Print Ready) */}
        <div className="print-scroll-reset clinical-scroll p-6 lg:p-8 xl:col-span-9 xl:overflow-y-auto">
          {!active ? (
            <div className="flex h-full items-center justify-center text-sm text-[#76726B]">
              请在左侧选择一份历史报告，或点击右上角生成新报告
            </div>
          ) : (
            <article className="surface-card print-sheet animate-fade-rise mx-auto max-w-[780px] rounded-2xl p-6 sm:p-10">
              {/* Document Top Action Bar (Hidden in Print) */}
              <div className="no-print mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[rgba(26,25,24,0.08)] pb-4">
                <span className="font-mono text-xs text-[#76726B]">
                  openCHA-CN · 临床随访评估单
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {active.trace_id && (
                    <button
                      type="button"
                      onClick={() => onInspectTrace(active.trace_id!)}
                      className="surface-card inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#1A1918] transition-colors duration-150 hover:bg-[#F2F0EA]"
                    >
                      <Info className="h-3.5 w-3.5 text-[#76726B]" strokeWidth={1.5} />
                      <span>分析依据</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handlePrint}
                    className="surface-card inline-flex h-8 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-[#1A1918] transition-colors duration-150 hover:bg-[#F2F0EA]"
                    title="打印或另存为 PDF 供门诊复诊携带"
                  >
                    <Printer className="h-3.5 w-3.5 text-[#76726B]" strokeWidth={1.5} />
                    <span>打印 / PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDownload(active)}
                    className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3.5 text-xs font-medium transition-[background-color,transform] duration-150 ${theme.primaryBtn}`}
                  >
                    <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                    <span>{userRole === "PATIENT" ? "导出 Markdown" : "导出报告"}</span>
                  </button>
                </div>
              </div>

              {/* Editorial Cover Title + Score Ring */}
              <div className="mb-6 flex flex-wrap items-start justify-between gap-6">
                <div className="min-w-0 flex-1">
                  <h3 className="font-display text-2xl font-semibold leading-snug text-[#1A1918]">
                    {patient.name} · 近 {active.period_days} 天健康评估报告
                  </h3>
                  <p className="mt-1.5 text-sm text-[#57544F]">{patient.baseline_notes}</p>
                </div>

                <ScoreRing
                  score={active.health_score}
                  riskLevel={active.risk_level}
                  size={78}
                  strokeWidth={6}
                  showLabel={true}
                />
              </div>

              {/* Notion-Style Structured Clinical Properties Table */}
              <dl className="mb-8 divide-y divide-[rgba(26,25,24,0.06)] border-y border-[rgba(26,25,24,0.08)] text-xs">
                <div className="grid grid-cols-12 gap-2 py-2.5">
                  <dt className="col-span-4 text-[#76726B] sm:col-span-3">基础档案</dt>
                  <dd className="col-span-8 font-medium text-[#1A1918] sm:col-span-9">
                    {patient.name}（{patient.gender}，{patient.age} 岁）· {patient.conditions.join("、")}
                  </dd>
                </div>
                <div className="grid grid-cols-12 gap-2 py-2.5">
                  <dt className="col-span-4 text-[#76726B] sm:col-span-3">风险分层</dt>
                  <dd className="col-span-8 flex flex-wrap items-center gap-2 sm:col-span-9">
                    <span
                      className={`rounded px-2 py-0.5 text-xs font-medium ${
                        (RISK_STYLE[active.risk_level] || RISK_STYLE.MEDIUM).cls
                      }`}
                    >
                      {(RISK_STYLE[active.risk_level] || RISK_STYLE.MEDIUM).label}
                    </span>
                    <span className="font-mono text-[#57544F] tabular-nums">
                      生成时间：{formatShortDate(active.created_at) || "最新"}
                    </span>
                  </dd>
                </div>
                <div className="grid grid-cols-12 gap-2 py-2.5">
                  <dt className="col-span-4 text-[#76726B] sm:col-span-3">当前用药</dt>
                  <dd className="col-span-8 text-[#1A1918] sm:col-span-9">
                    {patient.medications.length > 0
                      ? patient.medications.map((m) => `${m.drug_name} (${m.dosage})`).join("；")
                      : "暂无长期处方用药"}
                  </dd>
                </div>
                {active.citations && active.citations.length > 0 && (
                  <div className="grid grid-cols-12 items-center gap-2 py-2.5">
                    <dt className="col-span-4 text-[#76726B] sm:col-span-3">循证指南依据</dt>
                    <dd className="col-span-8 flex flex-wrap gap-1.5 sm:col-span-9">
                      {active.citations.slice(0, 6).map((c) => (
                        <button
                          key={c}
                          type="button"
                          onClick={active.trace_id ? () => onInspectTrace(active.trace_id!) : undefined}
                          className="evidence-tick cursor-pointer"
                        >
                          [{c}]
                        </button>
                      ))}
                    </dd>
                  </div>
                )}
              </dl>

              {/* Editorial Clinical Markdown Body */}
              <MarkdownRenderer
                content={active.markdown_content}
                onCitationClick={active.trace_id ? () => onInspectTrace(active.trace_id!) : undefined}
              />
            </article>
          )}
        </div>
      </div>
    </div>
  );
};

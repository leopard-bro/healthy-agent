/** Component C03: Personalized Health Evaluation Reports Center & Markdown Exporter (UC_06) */
import React from "react";
import { Download, Eye, FileText, RefreshCw } from "lucide-react";
import type { HealthReportItem, PatientSummary } from "../services/types";
import { MarkdownRenderer } from "./MarkdownRenderer";

interface Props {
  patient: PatientSummary;
  reports: HealthReportItem[];
  selectedReportId: string | null;
  onSelectReport: (id: string) => void;
  onGenerateReport: () => Promise<void>;
  onInspectTrace: (traceId: string) => void;
  generating: boolean;
}

const RISK_STYLE: Record<string, { label: string; cls: string }> = {
  HIGH: { label: "中高风险", cls: "bg-rose-100 text-rose-800 ring-rose-200" },
  MEDIUM: { label: "中度关注", cls: "bg-amber-100 text-amber-800 ring-amber-200" },
  LOW: { label: "总体平稳", cls: "bg-emerald-100 text-emerald-800 ring-emerald-200" },
};

export const ReportModal: React.FC<Props> = ({
  patient,
  reports,
  selectedReportId,
  onSelectReport,
  onGenerateReport,
  onInspectTrace,
  generating,
}) => {
  const active = reports.find((r) => r.id === selectedReportId) || reports[0] || null;

  const handleDownload = (rpt: HealthReportItem) => {
    const blob = new Blob([rpt.markdown_content], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `openCHA-健康评估报告-${patient.name}-${rpt.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full flex-col bg-slate-50/70">
      <div className="flex items-center justify-between border-b border-slate-200 bg-white px-5 py-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#1B365D]">
            <FileText className="h-5 w-5 text-teal-700" />
            个性化结构化健康评估报告中心（UC_06）
          </h2>
          <p className="text-xs text-slate-500">两阶段 DAG 聚合体征趋势、用药风险与临床指南自动合成并归档</p>
        </div>
        <button
          type="button"
          disabled={generating}
          onClick={onGenerateReport}
          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${generating ? "animate-spin" : ""}`} />
          {generating ? "正在生成新报告..." : "立即生成近 30 天评估报告"}
        </button>
      </div>

      <div className="grid flex-1 grid-cols-1 overflow-hidden lg:grid-cols-12">
        {/* Left report archive list */}
        <div className="clinical-scroll border-r border-slate-200 bg-white p-3.5 lg:col-span-4 overflow-y-auto">
          <p className="mb-2 text-xs font-bold text-slate-500">历史归档报告（{reports.length}）</p>
          {reports.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center text-xs text-slate-400">
              暂无历史报告，点击右上角按钮即可通过多工具编排一键生成。
            </div>
          ) : (
            <div className="space-y-2">
              {reports.map((r) => {
                const rk = RISK_STYLE[r.risk_level] || RISK_STYLE.MEDIUM;
                const isSel = active?.id === r.id;
                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReport(r.id)}
                    className={`w-full rounded-xl border p-3 text-left transition ${
                      isSel
                        ? "border-teal-500 bg-teal-50/50 ring-1 ring-teal-500/30"
                        : "border-slate-200 bg-white hover:bg-slate-50"
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-xs font-bold text-[#1B365D]">{r.id}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ring-1 ${rk.cls}`}>
                        {rk.label}
                      </span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between text-xs text-slate-600">
                      <span>周期：近 {r.period_days} 天</span>
                      <span className="font-bold text-teal-800">评分 {r.health_score}/100</span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Right report preview */}
        <div className="clinical-scroll overflow-y-auto p-5 lg:col-span-8">
          {!active ? (
            <div className="flex h-full items-center justify-center text-xs text-slate-400">
              请选择或生成一份健康评估报告以预览详情
            </div>
          ) : (
            <div className="mx-auto max-w-3xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <span className="font-mono text-xs text-slate-500">报告编号：{active.id}</span>
                <div className="flex items-center gap-2">
                  {active.trace_id && (
                    <button
                      type="button"
                      onClick={() => onInspectTrace(active.trace_id!)}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-[#1B365D] hover:bg-slate-200"
                    >
                      <Eye className="h-3.5 w-3.5" />
                      查看生成轨迹
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleDownload(active)}
                    className="inline-flex items-center gap-1 rounded-lg bg-[#1B365D] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#142947]"
                  >
                    <Download className="h-3.5 w-3.5" />
                    导出 Markdown
                  </button>
                </div>
              </div>
              <MarkdownRenderer content={active.markdown_content} />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

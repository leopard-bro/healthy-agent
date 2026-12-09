/** Component C03: Patient Time-Series Vitals Dashboard & Quick Entry (UC_03 / UC_06) */
import React, { useState } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, FileText, PlusCircle } from "lucide-react";
import type { PatientSummary, VitalPoint } from "../services/types";

interface Props {
  patient: PatientSummary;
  vitals: VitalPoint[];
  onAddVital: (payload: {
    systolic_bp: number;
    diastolic_bp: number;
    fasting_glucose: number;
    heart_rate: number;
    sleep_hours: number;
    notes: string;
  }) => Promise<void>;
  onGenerateReport: () => Promise<void>;
  generatingReport: boolean;
}

export const VitalsDashboard: React.FC<Props> = ({
  patient,
  vitals,
  onAddVital,
  onGenerateReport,
  generatingReport,
}) => {
  const [showForm, setShowForm] = useState(false);
  const [sbp, setSbp] = useState("138");
  const [dbp, setDbp] = useState("86");
  const [glu, setGlu] = useState("6.1");
  const [hr, setHr] = useState("76");
  const [sleep, setSleep] = useState("6.8");
  const [notes, setNotes] = useState("晨起静坐5分钟规范测量");
  const [saving, setSaving] = useState(false);

  const chartData = vitals.map((v) => ({
    date: v.recorded_at.slice(5, 10),
    收缩压: v.systolic_bp,
    舒张压: v.diastolic_bp,
    空腹血糖: v.fasting_glucose,
    静息心率: v.heart_rate,
    睡眠时长: v.sleep_hours,
  }));

  const latest = vitals[vitals.length - 1];
  const avgSbp = vitals.length ? (vitals.reduce((a, b) => a + b.systolic_bp, 0) / vitals.length).toFixed(1) : "-";
  const avgDbp = vitals.length ? (vitals.reduce((a, b) => a + b.diastolic_bp, 0) / vitals.length).toFixed(1) : "-";
  const avgGlu = vitals.length ? (vitals.reduce((a, b) => a + b.fasting_glucose, 0) / vitals.length).toFixed(2) : "-";
  const avgSleep = vitals.length ? (vitals.reduce((a, b) => a + b.sleep_hours, 0) / vitals.length).toFixed(1) : "-";

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await onAddVital({
        systolic_bp: Number(sbp),
        diastolic_bp: Number(dbp),
        fasting_glucose: Number(glu),
        heart_rate: Number(hr),
        sleep_hours: Number(sleep),
        notes,
      });
      setShowForm(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-slate-50/70 p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-[#1B365D]">
            <Activity className="h-5 w-5 text-teal-700" />
            {patient.name} · 近 30 天生理体征趋势看板（C03）
          </h2>
          <p className="text-xs text-slate-500">本地数据库实时驱动，供 T01/T02 本地沙箱插件直接统计分析</p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowForm((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            <PlusCircle className="h-4 w-4 text-teal-700" />
            录入今日体征
          </button>
          <button
            type="button"
            disabled={generatingReport}
            onClick={onGenerateReport}
            className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-teal-800 disabled:opacity-50"
          >
            <FileText className="h-4 w-4" />
            {generatingReport ? "多工具编排生成中..." : "一键生成 30 天评估报告"}
          </button>
        </div>
      </div>

      {showForm && (
        <form onSubmit={handleSave} className="mb-4 rounded-xl border border-teal-200 bg-white p-4 shadow-sm">
          <p className="mb-3 text-xs font-bold text-[#1B365D]">新增监测记录（即时写入本地 SQLite 体征表）</p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            <label className="text-xs text-slate-600">
              收缩压 (mmHg)
              <input value={sbp} onChange={(e) => setSbp(e.target.value)} type="number" step="0.5" required className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
            </label>
            <label className="text-xs text-slate-600">
              舒张压 (mmHg)
              <input value={dbp} onChange={(e) => setDbp(e.target.value)} type="number" step="0.5" required className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
            </label>
            <label className="text-xs text-slate-600">
              空腹血糖 (mmol/L)
              <input value={glu} onChange={(e) => setGlu(e.target.value)} type="number" step="0.1" required className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
            </label>
            <label className="text-xs text-slate-600">
              静息心率 (bpm)
              <input value={hr} onChange={(e) => setHr(e.target.value)} type="number" required className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
            </label>
            <label className="text-xs text-slate-600">
              夜间睡眠 (h)
              <input value={sleep} onChange={(e) => setSleep(e.target.value)} type="number" step="0.1" required className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-sm" />
            </label>
          </div>
          <div className="mt-3 flex items-center gap-2">
            <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="备注（如服药、作息或症状）" className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
            <button type="submit" disabled={saving} className="rounded-lg bg-[#1B365D] px-4 py-1.5 text-xs font-semibold text-white">
              {saving ? "保存中..." : "保存记录"}
            </button>
          </div>
        </form>
      )}

      {/* KPI Cards */}
      <div className="mb-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <span className="text-[11px] font-medium text-slate-500">30 天血压均值</span>
          <div className="mt-1 text-xl font-bold text-[#1B365D]">
            {avgSbp}/{avgDbp} <span className="text-xs font-normal text-slate-400">mmHg</span>
          </div>
          <span className="text-[11px] text-slate-500">最新：{latest ? `${latest.systolic_bp}/${latest.diastolic_bp}` : "-"}</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <span className="text-[11px] font-medium text-slate-500">空腹血糖均值</span>
          <div className="mt-1 text-xl font-bold text-teal-800">
            {avgGlu} <span className="text-xs font-normal text-slate-400">mmol/L</span>
          </div>
          <span className="text-[11px] text-slate-500">临床目标：4.4 ~ 7.0</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <span className="text-[11px] font-medium text-slate-500">平均夜间睡眠</span>
          <div className="mt-1 text-xl font-bold text-indigo-900">
            {avgSleep} <span className="text-xs font-normal text-slate-400">小时</span>
          </div>
          <span className="text-[11px] text-slate-500">成人推荐：7.0 ~ 8.0h</span>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
          <span className="text-[11px] font-medium text-slate-500">在服长期用药</span>
          <div className="mt-1 text-xl font-bold text-rose-800">
            {patient.medications.length} <span className="text-xs font-normal text-slate-400">种</span>
          </div>
          <span className="truncate text-[11px] text-slate-500">
            {patient.medications.map((m) => m.drug_name).join("、") || "无处方药"}
          </span>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-3 text-xs font-bold text-[#1B365D]">收缩压 / 舒张压变化趋势（虚线为 140/90 临床阈值）</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={[60, 175]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={140} stroke="#dc2626" strokeDasharray="4 4" />
                <ReferenceLine y={90} stroke="#f59e0b" strokeDasharray="4 4" />
                <Line isAnimationActive={false} type="monotone" dataKey="收缩压" stroke="#1B365D" strokeWidth={2.2} dot={{ r: 2.5 }} />
                <Line isAnimationActive={false} type="monotone" dataKey="舒张压" stroke="#0F766E" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="mb-3 text-xs font-bold text-[#1B365D]">空腹血糖（mmol/L）与夜间睡眠（小时）联动趋势</h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis domain={[3.5, 10]} tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <ReferenceLine y={7.0} stroke="#dc2626" strokeDasharray="4 4" />
                <ReferenceLine y={6.0} stroke="#6366f1" strokeDasharray="4 4" />
                <Line isAnimationActive={false} type="monotone" dataKey="空腹血糖" stroke="#b91c1c" strokeWidth={2.2} dot={{ r: 2.5 }} />
                <Line isAnimationActive={false} type="monotone" dataKey="睡眠时长" stroke="#4338ca" strokeWidth={2} dot={{ r: 2 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Patient Time-Series Vitals Dashboard — Glassmorphism Area Charts, Range Gauges & Time-Window Filter */
import React, { useMemo, useState } from "react";
import {
  Area,
  AreaChart,
  CartesianGrid,
  Legend,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Activity, FileText, Pill, PlusCircle } from "lucide-react";
import type { RoleTheme, UserRole } from "../config/roleConfig";
import type { PatientSummary, ToastItem, VitalPoint } from "../services/types";
import { evaluateBpStatus, evaluateGlucoseStatus, evaluateSleepStatus } from "../utils/humanize";
import { RangeGaugeBar } from "./ui/HealthVisuals";

interface Props {
  patient: PatientSummary;
  userRole: UserRole;
  theme: RoleTheme;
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
  onNotify?: (toast: Omit<ToastItem, "id">) => void;
}

const WINDOWS: (7 | 14 | 30)[] = [7, 14, 30];

export const VitalsDashboard: React.FC<Props> = ({
  patient,
  userRole,
  theme,
  vitals,
  onAddVital,
  onGenerateReport,
  generatingReport,
  onNotify,
}) => {
  const [windowDays, setWindowDays] = useState<7 | 14 | 30>(30);
  const [showForm, setShowForm] = useState(false);
  const [sbp, setSbp] = useState("138");
  const [dbp, setDbp] = useState("86");
  const [glu, setGlu] = useState("6.1");
  const [hr, setHr] = useState("76");
  const [sleep, setSleep] = useState("6.8");
  const [notes, setNotes] = useState("晨起静坐5分钟规范测量");
  const [saving, setSaving] = useState(false);

  const visibleVitals = useMemo(() => vitals.slice(-windowDays), [vitals, windowDays]);

  const chartData = useMemo(
    () =>
      visibleVitals.map((v) => ({
        date: v.recorded_at.slice(5, 10),
        收缩压: v.systolic_bp,
        舒张压: v.diastolic_bp,
        空腹血糖: v.fasting_glucose,
        静息心率: v.heart_rate,
        睡眠时长: v.sleep_hours,
      })),
    [visibleVitals]
  );

  const latest = visibleVitals[visibleVitals.length - 1];
  const avgSbpNum = visibleVitals.length
    ? visibleVitals.reduce((a, b) => a + b.systolic_bp, 0) / visibleVitals.length
    : NaN;
  const avgDbpNum = visibleVitals.length
    ? visibleVitals.reduce((a, b) => a + b.diastolic_bp, 0) / visibleVitals.length
    : NaN;
  const avgGluNum = visibleVitals.length
    ? visibleVitals.reduce((a, b) => a + b.fasting_glucose, 0) / visibleVitals.length
    : NaN;
  const avgSleepNum = visibleVitals.length
    ? visibleVitals.reduce((a, b) => a + b.sleep_hours, 0) / visibleVitals.length
    : NaN;

  const avgSbp = Number.isFinite(avgSbpNum) ? avgSbpNum.toFixed(1) : "-";
  const avgDbp = Number.isFinite(avgDbpNum) ? avgDbpNum.toFixed(1) : "-";
  const avgGlu = Number.isFinite(avgGluNum) ? avgGluNum.toFixed(2) : "-";
  const avgSleep = Number.isFinite(avgSleepNum) ? avgSleepNum.toFixed(1) : "-";

  const bpStatus = evaluateBpStatus(avgSbpNum, avgDbpNum);
  const gluStatus = evaluateGlucoseStatus(avgGluNum);
  const sleepStatus = evaluateSleepStatus(avgSleepNum);

  // Live preview badges inside quick-entry form
  const previewBp = evaluateBpStatus(Number(sbp), Number(dbp));
  const previewGlu = evaluateGlucoseStatus(Number(glu));
  const previewSleep = evaluateSleepStatus(Number(sleep));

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
      onNotify?.({
        title: "已保存今日体征记录",
        description: `血压 ${sbp}/${dbp} mmHg · 血糖 ${glu} mmol/L`,
        tone: "success",
      });
    } catch (err) {
      onNotify?.({
        title: "保存失败",
        description: err instanceof Error ? err.message : "请检查数值后重试",
        tone: "error",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="clinical-scroll h-full overflow-y-auto bg-transparent p-6 lg:p-8">
      <div className="mx-auto max-w-6xl space-y-6">
        {/* Header & Frosted Time-Window Segmented Switch */}
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2.5 text-xl font-bold text-slate-900">
              <div className={`flex h-9 w-9 items-center justify-center rounded-xl text-white ${theme.logoBg}`}>
                <Activity className="h-5 w-5" />
              </div>
              {userRole === "PATIENT" ? "我的健康数据趋势" : `${patient.name} 的体征随访曲线`}
            </h2>
            <p className="mt-1 text-sm text-slate-500">
              {userRole === "PATIENT"
                ? `近 ${windowDays} 天居家体征监测记录与波动总览`
                : `查看 ${patient.name} 近 ${windowDays} 天血压、血糖与睡眠趋势，支持随访代录`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Segmented Pill Control */}
            <div className="glass-pill inline-flex items-center rounded-2xl p-1 shadow-xs ring-1 ring-slate-200/70">
              {WINDOWS.map((d) => {
                const active = windowDays === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setWindowDays(d)}
                    className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition ${
                      active
                        ? `${theme.primaryBtn}`
                        : "text-slate-600 hover:bg-white/70 hover:text-slate-900"
                    }`}
                  >
                    近 {d} 天
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowForm((s) => !s)}
              className="glass-pill inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200/70 transition hover:bg-white"
            >
              <PlusCircle className={`h-4 w-4 ${theme.accentText}`} />
              {showForm ? "收起录入表单" : userRole === "PATIENT" ? "记录今日体征" : "代录随访体征"}
            </button>

            <button
              type="button"
              disabled={generatingReport}
              onClick={onGenerateReport}
              className={`inline-flex items-center gap-2 rounded-2xl px-5 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${theme.primaryBtn}`}
            >
              <FileText className="h-4 w-4" />
              {generatingReport ? "正在生成评估报告..." : "生成近 30 天健康报告"}
            </button>
          </div>
        </div>

        {/* Add Vital Glass Form with Live Range Preview */}
        {showForm && (
          <form onSubmit={handleSave} className="card-soft animate-fade-slide-up rounded-3xl p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">录入今日居家监测数值</h3>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-0.5 font-semibold ${previewBp.cls}`}>
                  血压预览：{previewBp.label}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 font-semibold ${previewGlu.cls}`}>
                  血糖预览：{previewGlu.label}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 font-semibold ${previewSleep.cls}`}>
                  睡眠预览：{previewSleep.label}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <label className="flex flex-col justify-end text-sm font-medium text-slate-700">
                收缩压 (mmHg)
                <input
                  value={sbp}
                  onChange={(e) => setSbp(e.target.value)}
                  type="number"
                  step="0.5"
                  required
                  className={`mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-[15px] tabular-nums outline-none transition focus:bg-white focus:ring-4 ${theme.ringFocus}`}
                />
              </label>
              <label className="flex flex-col justify-end text-sm font-medium text-slate-700">
                舒张压 (mmHg)
                <input
                  value={dbp}
                  onChange={(e) => setDbp(e.target.value)}
                  type="number"
                  step="0.5"
                  required
                  className={`mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-[15px] tabular-nums outline-none transition focus:bg-white focus:ring-4 ${theme.ringFocus}`}
                />
              </label>
              <label className="flex flex-col justify-end text-sm font-medium text-slate-700">
                空腹血糖 (mmol/L)
                <input
                  value={glu}
                  onChange={(e) => setGlu(e.target.value)}
                  type="number"
                  step="0.1"
                  required
                  className={`mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-[15px] tabular-nums outline-none transition focus:bg-white focus:ring-4 ${theme.ringFocus}`}
                />
              </label>
              <label className="flex flex-col justify-end text-sm font-medium text-slate-700">
                静息心率 (次/分)
                <input
                  value={hr}
                  onChange={(e) => setHr(e.target.value)}
                  type="number"
                  required
                  className={`mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-[15px] tabular-nums outline-none transition focus:bg-white focus:ring-4 ${theme.ringFocus}`}
                />
              </label>
              <label className="flex flex-col justify-end text-sm font-medium text-slate-700">
                夜间睡眠 (小时)
                <input
                  value={sleep}
                  onChange={(e) => setSleep(e.target.value)}
                  type="number"
                  step="0.1"
                  required
                  className={`mt-1.5 w-full rounded-xl border border-slate-200/90 bg-white/80 px-3.5 py-2.5 text-[15px] tabular-nums outline-none transition focus:bg-white focus:ring-4 ${theme.ringFocus}`}
                />
              </label>
            </div>
            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="备注测量状态（如：晨起服药前、熬夜后等）"
                className={`flex-1 rounded-xl border border-slate-200/90 bg-white/80 px-4 py-2.5 text-sm outline-none transition focus:bg-white focus:ring-4 ${theme.ringFocus}`}
              />
              <button
                type="submit"
                disabled={saving}
                className={`rounded-xl px-6 py-2.5 text-sm font-semibold transition disabled:opacity-50 ${theme.primaryBtn}`}
              >
                {saving ? "正在保存..." : "保存监测记录"}
              </button>
            </div>
          </form>
        )}

        {/* KPI Cards with Visual Clinical Range Gauge Bars */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="card-soft glass-card-hover flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-500">近 {windowDays} 天平均血压</span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${bpStatus.cls}`}>
                  {bpStatus.label}
                </span>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {avgSbp}/{avgDbp}
                <span className="ml-1.5 text-xs font-normal text-slate-400">mmHg</span>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <RangeGaugeBar
                value={avgSbpNum}
                min={90}
                max={180}
                zones={[
                  { start: 90, end: 130, color: "#10b981" },
                  { start: 130, end: 140, color: "#f59e0b" },
                  { start: 140, end: 180, color: "#f43f5e" },
                ]}
                markerColor={avgSbpNum >= 140 ? "#e11d48" : avgSbpNum >= 130 ? "#d97706" : "#059669"}
                labels={["90", "130/140", "180"]}
              />
              <p className="text-xs text-slate-500 tabular-nums">
                最近一次：{latest ? `${latest.systolic_bp}/${latest.diastolic_bp} mmHg` : "暂无"}
              </p>
            </div>
          </div>

          <div className="card-soft glass-card-hover flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-500">平均空腹血糖</span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${gluStatus.cls}`}>
                  {gluStatus.label}
                </span>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {avgGlu}
                <span className="ml-1.5 text-xs font-normal text-slate-400">mmol/L</span>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <RangeGaugeBar
                value={avgGluNum}
                min={3.5}
                max={11}
                zones={[
                  { start: 3.5, end: 4.4, color: "#38bdf8" },
                  { start: 4.4, end: 6.1, color: "#10b981" },
                  { start: 6.1, end: 7.0, color: "#f59e0b" },
                  { start: 7.0, end: 11, color: "#f43f5e" },
                ]}
                markerColor={avgGluNum > 7.0 ? "#e11d48" : avgGluNum > 6.1 ? "#d97706" : "#059669"}
                labels={["3.5", "4.4~7.0", "11.0"]}
              />
              <p className="text-xs text-slate-500">参考目标：4.4 ~ 7.0 mmol/L</p>
            </div>
          </div>

          <div className="card-soft glass-card-hover flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium text-slate-500">平均夜间睡眠</span>
                <span className={`shrink-0 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${sleepStatus.cls}`}>
                  {sleepStatus.label}
                </span>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {avgSleep}
                <span className="ml-1.5 text-xs font-normal text-slate-400">小时</span>
              </div>
            </div>
            <div className="mt-4 space-y-2">
              <RangeGaugeBar
                value={avgSleepNum}
                min={4}
                max={10}
                zones={[
                  { start: 4, end: 6, color: "#f43f5e" },
                  { start: 6, end: 7, color: "#f59e0b" },
                  { start: 7, end: 9, color: "#10b981" },
                  { start: 9, end: 10, color: "#f59e0b" },
                ]}
                markerColor={avgSleepNum < 6 ? "#e11d48" : avgSleepNum < 7 ? "#d97706" : "#059669"}
                labels={["4h", "7~9h", "10h"]}
              />
              <p className="text-xs text-slate-500">成人推荐：每晚 7.0 ~ 8.0 小时</p>
            </div>
          </div>

          <div className="card-soft glass-card-hover flex flex-col justify-between rounded-3xl p-5">
            <div>
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-500">
                  <Pill className="h-4 w-4 text-rose-500" />
                  长期规律用药
                </span>
                <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-semibold text-slate-600 ring-1 ring-slate-200/70">
                  日常管理
                </span>
              </div>
              <div className="mt-3 text-3xl font-bold tracking-tight text-slate-900 tabular-nums">
                {patient.medications.length}
                <span className="ml-1.5 text-xs font-normal text-slate-400">种</span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-1.5">
              {patient.medications.length > 0 ? (
                patient.medications.map((m) => (
                  <span
                    key={m.id}
                    className="max-w-full truncate rounded-full bg-white/80 px-2.5 py-1 text-xs font-medium text-slate-700 ring-1 ring-slate-200/80"
                    title={`${m.drug_name} ${m.dosage}`}
                  >
                    {m.drug_name}
                  </span>
                ))
              ) : (
                <span className="text-xs text-slate-400">当前无处方用药</span>
              )}
            </div>
          </div>
        </div>

        {/* Gradient Area Charts */}
        <div className="grid grid-cols-1 gap-5 xl:grid-cols-2">
          <div className="card-soft glass-card-hover rounded-3xl p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">血压变化趋势</h3>
                <p className="mt-0.5 text-xs text-slate-500">红/橙虚线分别代表收缩压 140、舒张压 90 警戒参考线</p>
              </div>
              <span className="rounded-full bg-teal-50/90 px-3 py-1 text-xs font-semibold text-teal-800 ring-1 ring-teal-200/70">
                近 {windowDays} 天
              </span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -8, bottom: 4 }}>
                  <defs>
                    <linearGradient id="gradSbp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0d9488" stopOpacity={0.32} />
                      <stop offset="95%" stopColor="#0d9488" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradDbp" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#0284c7" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#0284c7" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis domain={[60, 175]} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      fontSize: 13,
                      borderRadius: 16,
                      background: "rgba(255, 255, 255, 0.92)",
                      backdropFilter: "blur(12px)",
                      border: "1px solid rgba(255, 255, 255, 0.95)",
                      boxShadow: "0 12px 28px -6px rgba(15, 23, 42, 0.12)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                  <ReferenceLine y={140} stroke="#f43f5e" strokeDasharray="4 4" />
                  <ReferenceLine y={90} stroke="#f59e0b" strokeDasharray="4 4" />
                  <Area
                    isAnimationActive={true}
                    type="monotone"
                    dataKey="收缩压"
                    stroke="#0d9488"
                    strokeWidth={2.5}
                    fill="url(#gradSbp)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: "#ffffff" }}
                  />
                  <Area
                    isAnimationActive={true}
                    type="monotone"
                    dataKey="舒张压"
                    stroke="#0284c7"
                    strokeWidth={2.2}
                    fill="url(#gradDbp)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: "#ffffff" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="card-soft glass-card-hover rounded-3xl p-6">
            <div className="mb-4 flex items-center justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-slate-900">空腹血糖与夜间睡眠趋势</h3>
                <p className="mt-0.5 text-xs text-slate-500">对照观察睡眠时长不足与次日血糖波动的关联</p>
              </div>
              <span className="rounded-full bg-indigo-50/90 px-3 py-1 text-xs font-semibold text-indigo-800 ring-1 ring-indigo-200/70">
                近 {windowDays} 天
              </span>
            </div>
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -8, bottom: 4 }}>
                  <defs>
                    <linearGradient id="gradGlu" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#e11d48" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#e11d48" stopOpacity={0.02} />
                    </linearGradient>
                    <linearGradient id="gradSleep" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#4f46e5" stopOpacity={0.26} />
                      <stop offset="95%" stopColor="#4f46e5" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.28)" vertical={false} />
                  <XAxis dataKey="date" tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <YAxis domain={[3.5, 10]} tick={{ fontSize: 12, fill: "#64748b" }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      fontSize: 13,
                      borderRadius: 16,
                      background: "rgba(255, 255, 255, 0.92)",
                      backdropFilter: "blur(12px)",
                      border: "1px solid rgba(255, 255, 255, 0.95)",
                      boxShadow: "0 12px 28px -6px rgba(15, 23, 42, 0.12)",
                    }}
                  />
                  <Legend wrapperStyle={{ fontSize: 13, paddingTop: 8 }} />
                  <ReferenceLine y={7.0} stroke="#f43f5e" strokeDasharray="4 4" />
                  <ReferenceLine y={6.0} stroke="#6366f1" strokeDasharray="4 4" />
                  <Area
                    isAnimationActive={true}
                    type="monotone"
                    dataKey="空腹血糖"
                    stroke="#e11d48"
                    strokeWidth={2.5}
                    fill="url(#gradGlu)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: "#ffffff" }}
                  />
                  <Area
                    isAnimationActive={true}
                    type="monotone"
                    dataKey="睡眠时长"
                    stroke="#4f46e5"
                    strokeWidth={2.2}
                    fill="url(#gradSleep)"
                    activeDot={{ r: 5, strokeWidth: 2, stroke: "#ffffff" }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

/** Patient Time-Series Vitals Dashboard — Apple-Precision Vital Quartet, Inline Threshold Labels & Whisper Tooltips */
import React, { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronUp, FileText, Plus } from "lucide-react";
import type { RoleTheme, UserRole } from "../config/roleConfig";
import type { PatientSummary, ToastItem, VitalPoint } from "../services/types";
import {
  evaluateBpStatus,
  evaluateGlucoseStatus,
  evaluateHeartRateStatus,
  evaluateSleepStatus,
  formatBpPair,
  formatGlucose,
  formatHeartRate,
  formatSleepHours,
} from "../utils/humanize";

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

interface CustomTooltipPayloadItem {
  name?: string;
  value?: number;
  color?: string;
}

interface CustomTooltipProps {
  active?: boolean;
  label?: string;
  payload?: CustomTooltipPayloadItem[];
  unitMap?: Record<string, string>;
}

const ClinicalChartTooltip: React.FC<CustomTooltipProps> = ({ active, label, payload, unitMap }) => {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="surface-panel rounded-lg px-3 py-2 text-xs">
      <div className="mb-1.5 font-mono text-[11px] font-medium text-[#64748B] tabular-nums">{label}</div>
      <div className="space-y-1">
        {payload.map((entry) => {
          const key = entry.name || "";
          const unit = unitMap?.[key] || "";
          const formatted =
            typeof entry.value === "number"
              ? key === "空腹血糖"
                ? entry.value.toFixed(2)
                : key === "睡眠时长"
                ? entry.value.toFixed(1)
                : String(Math.round(entry.value))
              : String(entry.value ?? "-");
          return (
            <div key={key} className="flex items-center justify-between gap-4">
              <span className="inline-flex items-center gap-1.5 text-[#475569]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: entry.color || "#0F172A" }}
                />
                <span>{key}</span>
              </span>
              <span className="font-mono font-medium text-[#0F172A] tabular-nums">
                {formatted}
                {unit ? ` ${unit}` : ""}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
};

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
  const [secondaryMetric, setSecondaryMetric] = useState<"glucose" | "sleep">("glucose");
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

  const stats = useMemo(() => {
    const n = visibleVitals.length;
    if (n === 0) {
      return {
        avgSbp: NaN,
        avgDbp: NaN,
        avgGlu: NaN,
        avgSleep: NaN,
        avgHr: NaN,
        bpHighCount: 0,
        gluInRangePct: 0,
        sleepLowCount: 0,
        minGlu: NaN,
        maxGlu: NaN,
        minSleep: NaN,
        maxSleep: NaN,
        minHr: NaN,
        maxHr: NaN,
      };
    }
    const avgSbp = visibleVitals.reduce((a, b) => a + b.systolic_bp, 0) / n;
    const avgDbp = visibleVitals.reduce((a, b) => a + b.diastolic_bp, 0) / n;
    const avgGlu = visibleVitals.reduce((a, b) => a + b.fasting_glucose, 0) / n;
    const avgSleep = visibleVitals.reduce((a, b) => a + b.sleep_hours, 0) / n;
    const avgHr = visibleVitals.reduce((a, b) => a + b.heart_rate, 0) / n;
    const bpHighCount = visibleVitals.filter((v) => v.systolic_bp >= 140 || v.diastolic_bp >= 90).length;
    const gluInRangeCount = visibleVitals.filter(
      (v) => v.fasting_glucose >= 4.4 && v.fasting_glucose <= 7.0
    ).length;
    const sleepLowCount = visibleVitals.filter((v) => v.sleep_hours < 6.0).length;
    const gluList = visibleVitals.map((v) => v.fasting_glucose);
    const sleepList = visibleVitals.map((v) => v.sleep_hours);
    const hrList = visibleVitals.map((v) => v.heart_rate);
    return {
      avgSbp,
      avgDbp,
      avgGlu,
      avgSleep,
      avgHr,
      bpHighCount,
      gluInRangePct: Math.round((gluInRangeCount / n) * 100),
      sleepLowCount,
      minGlu: Math.min(...gluList),
      maxGlu: Math.max(...gluList),
      minSleep: Math.min(...sleepList),
      maxSleep: Math.max(...sleepList),
      minHr: Math.min(...hrList),
      maxHr: Math.max(...hrList),
    };
  }, [visibleVitals]);

  const latest = visibleVitals[visibleVitals.length - 1];
  const bpStatus = evaluateBpStatus(stats.avgSbp, stats.avgDbp);
  const gluStatus = evaluateGlucoseStatus(stats.avgGlu);
  const sleepStatus = evaluateSleepStatus(stats.avgSleep);
  const hrStatus = evaluateHeartRateStatus(stats.avgHr);

  const sleepDelta = Number.isFinite(stats.avgSleep) ? stats.avgSleep - 7.0 : NaN;
  const sleepDeltaText = Number.isFinite(sleepDelta)
    ? `${sleepDelta >= 0 ? "+" : ""}${sleepDelta.toFixed(1)} h`
    : "-";

  const previewBp = evaluateBpStatus(Number(sbp), Number(dbp));
  const previewGlu = evaluateGlucoseStatus(Number(glu));
  const previewSleep = evaluateSleepStatus(Number(sleep));
  const previewHr = evaluateHeartRateStatus(Number(hr));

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
        description: `血压 ${sbp}/${dbp} mmHg · 血糖 ${Number(glu).toFixed(2)} mmol/L · 心率 ${hr} 次/分`,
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
    <div className="clinical-scroll h-full overflow-y-auto bg-[#F8FAFC] p-6 lg:p-8">
      <div className="mx-auto max-w-[1440px] space-y-6">
        {/* Quiet Editorial Header */}
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#0F172A]">
              {userRole === "PATIENT" ? "居家体征监测" : `${patient.name} · 体征随访曲线`}
            </h2>
            <p className="mt-1 text-sm text-[#475569]">
              {userRole === "PATIENT"
                ? `近 ${windowDays} 天血压、空腹血糖、夜间睡眠与静息心率总览`
                : `近 ${windowDays} 天慢病核心体征趋势，支持随访代录与报告归档`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* Quiet Segmented Window Switch */}
            <div className="inline-flex items-center rounded-lg bg-[#E2E8F0] p-1">
              {WINDOWS.map((d) => {
                const active = windowDays === d;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setWindowDays(d)}
                    className={`h-7 rounded-md px-3 text-xs font-medium transition-colors duration-150 ${
                      active
                        ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                        : "text-[#475569] hover:text-[#0F172A]"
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
              className="surface-card inline-flex h-9 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-[#0F172A] transition-colors duration-150 hover:bg-[#F1F5F9]"
            >
              {showForm ? (
                <ChevronUp className="h-4 w-4 text-[#64748B]" strokeWidth={1.5} />
              ) : (
                <Plus className="h-4 w-4 text-[#64748B]" strokeWidth={1.5} />
              )}
              <span>{showForm ? "收起录入" : userRole === "PATIENT" ? "记录今日体征" : "代录体征"}</span>
            </button>

            <button
              type="button"
              disabled={generatingReport}
              onClick={onGenerateReport}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg px-4 text-sm font-medium transition-[background-color,transform] duration-150 disabled:opacity-50 ${theme.primaryBtn}`}
            >
              <FileText className="h-4 w-4" strokeWidth={1.5} />
              <span>{generatingReport ? "正在生成报告" : "生成近 30 天报告"}</span>
            </button>
          </div>
        </div>

        {/* Add Vital Flat Form */}
        {showForm && (
          <form onSubmit={handleSave} className="surface-card animate-fade-rise rounded-xl p-6">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-[rgba(15,23,42,0.08)] pb-3">
              <h3 className="text-sm font-semibold text-[#0F172A]">录入今日监测数值</h3>
              <div className="flex flex-wrap items-center gap-4 text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${previewBp.dotCls}`} />
                  血压：{previewBp.label}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${previewGlu.dotCls}`} />
                  血糖：{previewGlu.label}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${previewSleep.dotCls}`} />
                  睡眠：{previewSleep.label}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className={`h-1.5 w-1.5 rounded-full ${previewHr.dotCls}`} />
                  心率：{previewHr.label}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
              <label className="flex flex-col justify-end text-xs font-medium text-[#475569]">
                收缩压 (mmHg)
                <input
                  value={sbp}
                  onChange={(e) => setSbp(e.target.value)}
                  type="number"
                  step="0.5"
                  required
                  className={`mt-1 h-10 w-full rounded-lg border border-[rgba(15,23,42,0.14)] bg-[#F8FAFC] px-3 font-mono text-sm text-[#0F172A] tabular-nums outline-none transition-colors duration-150 focus:bg-[#FFFFFF] ${theme.focusInput}`}
                />
              </label>
              <label className="flex flex-col justify-end text-xs font-medium text-[#475569]">
                舒张压 (mmHg)
                <input
                  value={dbp}
                  onChange={(e) => setDbp(e.target.value)}
                  type="number"
                  step="0.5"
                  required
                  className={`mt-1 h-10 w-full rounded-lg border border-[rgba(15,23,42,0.14)] bg-[#F8FAFC] px-3 font-mono text-sm text-[#0F172A] tabular-nums outline-none transition-colors duration-150 focus:bg-[#FFFFFF] ${theme.focusInput}`}
                />
              </label>
              <label className="flex flex-col justify-end text-xs font-medium text-[#475569]">
                空腹血糖 (mmol/L)
                <input
                  value={glu}
                  onChange={(e) => setGlu(e.target.value)}
                  type="number"
                  step="0.1"
                  required
                  className={`mt-1 h-10 w-full rounded-lg border border-[rgba(15,23,42,0.14)] bg-[#F8FAFC] px-3 font-mono text-sm text-[#0F172A] tabular-nums outline-none transition-colors duration-150 focus:bg-[#FFFFFF] ${theme.focusInput}`}
                />
              </label>
              <label className="flex flex-col justify-end text-xs font-medium text-[#475569]">
                静息心率 (次/分)
                <input
                  value={hr}
                  onChange={(e) => setHr(e.target.value)}
                  type="number"
                  required
                  className={`mt-1 h-10 w-full rounded-lg border border-[rgba(15,23,42,0.14)] bg-[#F8FAFC] px-3 font-mono text-sm text-[#0F172A] tabular-nums outline-none transition-colors duration-150 focus:bg-[#FFFFFF] ${theme.focusInput}`}
                />
              </label>
              <label className="flex flex-col justify-end text-xs font-medium text-[#475569]">
                夜间睡眠 (小时)
                <input
                  value={sleep}
                  onChange={(e) => setSleep(e.target.value)}
                  type="number"
                  step="0.1"
                  required
                  className={`mt-1 h-10 w-full rounded-lg border border-[rgba(15,23,42,0.14)] bg-[#F8FAFC] px-3 font-mono text-sm text-[#0F172A] tabular-nums outline-none transition-colors duration-150 focus:bg-[#FFFFFF] ${theme.focusInput}`}
                />
              </label>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3">
              <input
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="测量状态备注（如晨起服药前）"
                className={`h-10 flex-1 rounded-lg border border-[rgba(15,23,42,0.14)] bg-[#F8FAFC] px-3 text-sm text-[#0F172A] outline-none transition-colors duration-150 placeholder:text-[#64748B] focus:bg-[#FFFFFF] ${theme.focusInput}`}
              />
              <button
                type="submit"
                disabled={saving}
                className={`h-10 rounded-lg px-5 text-sm font-medium transition-[background-color,transform] duration-150 disabled:opacity-50 ${theme.primaryBtn}`}
              >
                {saving ? "正在保存" : "保存记录"}
              </button>
            </div>
          </form>
        )}

        {/* Apple-Precision Coherent 4-Vital KPI Quartet */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <div className="surface-card flex flex-col justify-between rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64748B]">近 {windowDays} 天平均血压</span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${bpStatus.cls}`}>
                {bpStatus.label}
              </span>
            </div>
            <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
              {formatBpPair(stats.avgSbp, stats.avgDbp)}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">mmHg</span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
              超标 {stats.bpHighCount}/{visibleVitals.length} 次 · 目标 &lt; 140/90
            </p>
          </div>

          <div className="surface-card flex flex-col justify-between rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64748B]">平均空腹血糖</span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${gluStatus.cls}`}>
                {gluStatus.label}
              </span>
            </div>
            <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
              {formatGlucose(stats.avgGlu)}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">mmol/L</span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
              达标率 {stats.gluInRangePct}% · 目标 4.4–7.0
            </p>
          </div>

          <div className="surface-card flex flex-col justify-between rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64748B]">平均夜间睡眠</span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${sleepStatus.cls}`}>
                {sleepStatus.label}
              </span>
            </div>
            <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
              {formatSleepHours(stats.avgSleep)}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">小时</span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
              较 7.0 h 基准 {sleepDeltaText} · 不足 {stats.sleepLowCount} 晚
            </p>
          </div>

          <div className="surface-card flex flex-col justify-between rounded-xl p-5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-[#64748B]">平均静息心率</span>
              <span className={`rounded px-1.5 py-0.5 text-xs font-medium ${hrStatus.cls}`}>
                {hrStatus.label}
              </span>
            </div>
            <div className="mt-3 font-mono text-3xl font-medium leading-none text-[#0F172A] tabular-nums">
              {formatHeartRate(stats.avgHr)}
              <span className="ml-1.5 font-sans text-xs font-normal text-[#64748B]">次/分</span>
            </div>
            <p className="mt-3 font-mono text-xs text-[#475569] tabular-nums">
              {Number.isFinite(stats.minHr)
                ? `区间 ${Math.round(stats.minHr)}–${Math.round(stats.maxHr)} · 参考 60–100`
                : "临床参考 60–100 次/分"}
            </p>
          </div>
        </div>

        {/* Asymmetric 8:4 Clinical Chart Hierarchy */}
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
          {/* Primary Moment (8 cols): Precision Blood Pressure Line Chart */}
          <div className="surface-card rounded-xl p-6 xl:col-span-8">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-baseline gap-3">
                <h3 className="text-base font-semibold text-[#0F172A]">血压临床监测趋势</h3>
                {latest && (
                  <span className="font-mono text-xs text-[#64748B] tabular-nums">
                    最近 {formatBpPair(latest.systolic_bp, latest.diastolic_bp)} mmHg
                  </span>
                )}
              </div>
              <div className="flex items-center gap-4 text-xs text-[#475569]">
                <span className="inline-flex items-center gap-1.5">
                  <span
                    className="h-0.5 w-3 rounded-full"
                    style={{ backgroundColor: theme.accentHex }}
                  />
                  收缩压
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-3 rounded-full bg-[#64748B]" />
                  舒张压
                </span>
              </div>
            </div>

            <div className="h-80 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 12, right: 40, left: -12, bottom: 4 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" vertical={false} />
                  <XAxis
                    dataKey="date"
                    tick={{ fontSize: 12, fill: "#64748B", fontFamily: "IBM Plex Mono, monospace" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    domain={[60, 175]}
                    tick={{ fontSize: 12, fill: "#64748B", fontFamily: "IBM Plex Mono, monospace" }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip
                    content={
                      <ClinicalChartTooltip unitMap={{ 收缩压: "mmHg", 舒张压: "mmHg" }} />
                    }
                  />
                  <ReferenceLine
                    y={140}
                    stroke="#DC2626"
                    strokeOpacity={0.55}
                    strokeDasharray="4 4"
                    label={{
                      value: "140",
                      position: "right",
                      fill: "#DC2626",
                      fontSize: 11,
                      fontFamily: "IBM Plex Mono, monospace",
                    }}
                  />
                  <ReferenceLine
                    y={90}
                    stroke="#B45309"
                    strokeOpacity={0.5}
                    strokeDasharray="4 4"
                    label={{
                      value: "90",
                      position: "right",
                      fill: "#B45309",
                      fontSize: 11,
                      fontFamily: "IBM Plex Mono, monospace",
                    }}
                  />
                  <Line
                    isAnimationActive={false}
                    type="monotone"
                    dataKey="收缩压"
                    stroke={theme.accentHex}
                    strokeWidth={2}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: "#FFFFFF", fill: theme.accentHex }}
                  />
                  <Line
                    isAnimationActive={false}
                    type="monotone"
                    dataKey="舒张压"
                    stroke="#64748B"
                    strokeWidth={1.5}
                    dot={false}
                    activeDot={{ r: 4, strokeWidth: 2, stroke: "#FFFFFF", fill: "#64748B" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Secondary Panel (4 cols): Independent-Axis Glucose / Sleep Breakdown */}
          <div className="surface-card flex flex-col justify-between rounded-xl p-6 xl:col-span-4">
            <div>
              <div className="mb-4 flex items-center justify-between gap-2">
                <h3 className="text-base font-semibold text-[#0F172A]">
                  {secondaryMetric === "glucose" ? "空腹血糖波动" : "夜间睡眠时长"}
                </h3>
                <div className="inline-flex rounded-lg bg-[#E2E8F0] p-1">
                  <button
                    type="button"
                    onClick={() => setSecondaryMetric("glucose")}
                    className={`h-6 rounded-md px-2 text-xs font-medium transition-colors duration-150 ${
                      secondaryMetric === "glucose"
                        ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    血糖
                  </button>
                  <button
                    type="button"
                    onClick={() => setSecondaryMetric("sleep")}
                    className={`h-6 rounded-md px-2 text-xs font-medium transition-colors duration-150 ${
                      secondaryMetric === "sleep"
                        ? "bg-[#FFFFFF] text-[#0F172A] shadow-[0_1px_2px_rgba(15,23,42,0.06)]"
                        : "text-[#475569] hover:text-[#0F172A]"
                    }`}
                  >
                    睡眠
                  </button>
                </div>
              </div>

              <div className="h-44 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={chartData} margin={{ top: 10, right: 36, left: -16, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" vertical={false} />
                    <XAxis
                      dataKey="date"
                      padding={{ left: 4, right: 8 }}
                      tick={{ fontSize: 11, fill: "#64748B", fontFamily: "IBM Plex Mono, monospace" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      domain={secondaryMetric === "glucose" ? [3.5, 9.5] : [4, 10]}
                      tick={{ fontSize: 11, fill: "#64748B", fontFamily: "IBM Plex Mono, monospace" }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      content={
                        <ClinicalChartTooltip
                          unitMap={{ 空腹血糖: "mmol/L", 睡眠时长: "h" }}
                        />
                      }
                    />
                    <ReferenceLine
                      y={7.0}
                      stroke={secondaryMetric === "glucose" ? "#DC2626" : "#15803D"}
                      strokeOpacity={0.5}
                      strokeDasharray="4 4"
                      label={{
                        value: "7.0",
                        position: "right",
                        fill: secondaryMetric === "glucose" ? "#DC2626" : "#15803D",
                        fontSize: 11,
                        fontFamily: "IBM Plex Mono, monospace",
                      }}
                    />
                    <Line
                      isAnimationActive={false}
                      type="monotone"
                      dataKey={secondaryMetric === "glucose" ? "空腹血糖" : "睡眠时长"}
                      stroke={theme.accentHex}
                      strokeWidth={2}
                      dot={false}
                      activeDot={{ r: 4, strokeWidth: 2, stroke: "#FFFFFF", fill: theme.accentHex }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            </div>

            {/* Structured Numeric Breakdown Table */}
            <dl className="mt-4 divide-y divide-[rgba(15,23,42,0.08)] border-t border-[rgba(15,23,42,0.08)] text-xs">
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#64748B]">最近一次记录</dt>
                <dd className="font-mono font-medium text-[#0F172A] tabular-nums">
                  {secondaryMetric === "glucose"
                    ? latest
                      ? `${formatGlucose(latest.fasting_glucose)} mmol/L`
                      : "-"
                    : latest
                    ? `${formatSleepHours(latest.sleep_hours)} 小时`
                    : "-"}
                </dd>
              </div>
              <div className="flex items-center justify-between py-2.5">
                <dt className="text-[#64748B]">近 {windowDays} 天极值区间</dt>
                <dd className="font-mono font-medium text-[#0F172A] tabular-nums">
                  {secondaryMetric === "glucose"
                    ? Number.isFinite(stats.minGlu)
                      ? `${formatGlucose(stats.minGlu)} – ${formatGlucose(stats.maxGlu)}`
                      : "-"
                    : Number.isFinite(stats.minSleep)
                    ? `${formatSleepHours(stats.minSleep)} – ${formatSleepHours(stats.maxSleep)} h`
                    : "-"}
                </dd>
              </div>
              <div className="flex items-center justify-between pt-2.5">
                <dt className="text-[#64748B]">
                  {secondaryMetric === "glucose" ? "临床参考范围" : "睡眠不足 (< 6h)"}
                </dt>
                <dd className="font-mono font-medium text-[#475569] tabular-nums">
                  {secondaryMetric === "glucose"
                    ? "4.40 – 7.00 mmol/L"
                    : `${stats.sleepLowCount} / ${visibleVitals.length} 晚`}
                </dd>
              </div>
            </dl>
          </div>
        </div>
      </div>
    </div>
  );
};

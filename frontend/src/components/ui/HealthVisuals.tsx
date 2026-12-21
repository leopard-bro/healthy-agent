/** Reusable Medical-Tech Glass Data Visualizations & Shimmer Skeletons */
import React, { useId } from "react";

interface ScoreRingProps {
  score: number;
  size?: number;
  strokeWidth?: number;
  riskLevel?: string;
  showLabel?: boolean;
}

export const ScoreRing: React.FC<ScoreRingProps> = ({
  score,
  size = 64,
  strokeWidth = 6,
  riskLevel,
  showLabel = false,
}) => {
  const gradId = useId().replace(/:/g, "");
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  const isHighRisk = riskLevel === "HIGH" || clamped < 60;
  const isMediumRisk = !isHighRisk && (riskLevel === "MEDIUM" || clamped < 80);

  const [startColor, endColor, textCls] = isHighRisk
    ? ["#f43f5e", "#e11d48", "text-rose-700"]
    : isMediumRisk
    ? ["#f59e0b", "#ea580c", "text-amber-700"]
    : ["#10b981", "#0d9488", "text-teal-700"];

  const fontSizeClass = size >= 76 ? "text-xl" : size >= 56 ? "text-base" : "text-xs";

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`健康评分 ${clamped} 分`}
    >
      <svg width={size} height={size} className="-rotate-90 drop-shadow-[0_2px_6px_rgba(15,23,42,0.06)]">
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={startColor} />
            <stop offset="100%" stopColor={endColor} />
          </linearGradient>
        </defs>
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(226, 232, 240, 0.75)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 0.7s cubic-bezier(0.16, 1, 0.3, 1)" }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className={`tabular-nums font-bold leading-none ${fontSizeClass} ${textCls}`}>{Math.round(clamped)}</span>
        {showLabel && <span className="mt-1 text-xs font-medium text-slate-400">分</span>}
      </div>
    </div>
  );
};

interface RangeZone {
  start: number;
  end: number;
  color: string;
}

interface RangeGaugeBarProps {
  value: number;
  min: number;
  max: number;
  zones: RangeZone[];
  markerColor?: string;
  labels?: [string, string, string];
}

export const RangeGaugeBar: React.FC<RangeGaugeBarProps> = ({
  value,
  min,
  max,
  zones,
  markerColor = "#0f172a",
  labels,
}) => {
  const span = Math.max(0.0001, max - min);
  const rawPct = Number.isFinite(value) ? ((value - min) / span) * 100 : 50;
  const pct = Math.max(4, Math.min(96, rawPct));

  return (
    <div className="w-full">
      <div className="relative h-2 w-full rounded-full bg-slate-200/70">
        <div className="flex h-full w-full overflow-hidden rounded-full">
          {zones.map((z, idx) => {
            const widthPct = Math.max(0, ((Math.min(max, z.end) - Math.max(min, z.start)) / span) * 100);
            return (
              <div
                key={idx}
                className="h-full"
                style={{ width: `${widthPct}%`, backgroundColor: z.color }}
              />
            );
          })}
        </div>
        {Number.isFinite(value) && (
          <span
            className="absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white shadow-md transition-all duration-500"
            style={{ left: `${pct}%`, backgroundColor: markerColor }}
          />
        )}
      </div>
      {labels && (
        <div className="mt-1.5 flex items-center justify-between text-xs text-slate-400 tabular-nums">
          <span>{labels[0]}</span>
          <span>{labels[1]}</span>
          <span>{labels[2]}</span>
        </div>
      )}
    </div>
  );
};

interface MiniSparklineProps {
  values: number[];
  threshold?: number;
  color?: string;
  width?: number;
  height?: number;
}

export const MiniSparkline: React.FC<MiniSparklineProps> = ({
  values,
  threshold,
  color = "#0284c7",
  width = 128,
  height = 38,
}) => {
  const gradId = useId().replace(/:/g, "");
  if (values.length < 2) {
    return <div style={{ width, height }} className="flex items-center text-xs text-slate-400">暂无趋势</div>;
  }

  const allVals = threshold !== undefined ? [...values, threshold] : values;
  const minVal = Math.min(...allVals) - 4;
  const maxVal = Math.max(...allVals) + 4;
  const range = Math.max(1, maxVal - minVal);
  const padX = 4;
  const padY = 4;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const points = values.map((v, idx) => {
    const x = padX + (idx / Math.max(1, values.length - 1)) * plotW;
    const y = padY + plotH - ((v - minVal) / range) * plotH;
    return { x, y };
  });

  const linePath = points.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L${points[points.length - 1].x.toFixed(1)},${(height - padY).toFixed(1)} L${points[0].x.toFixed(1)},${(height - padY).toFixed(1)} Z`;
  const lastPt = points[points.length - 1];
  const thresholdY =
    threshold !== undefined ? padY + plotH - ((threshold - minVal) / range) * plotH : null;

  return (
    <svg width={width} height={height} className="overflow-visible">
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.28" />
          <stop offset="100%" stopColor={color} stopOpacity="0.02" />
        </linearGradient>
      </defs>
      {thresholdY !== null && (
        <line
          x1={padX}
          y1={thresholdY}
          x2={width - padX}
          y2={thresholdY}
          stroke="#f43f5e"
          strokeWidth="1"
          strokeDasharray="3 3"
          opacity="0.7"
        />
      )}
      <path d={areaPath} fill={`url(#${gradId})`} />
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastPt.x} cy={lastPt.y} r="3.5" fill={color} stroke="#ffffff" strokeWidth="1.5" />
    </svg>
  );
};

export const SkeletonDashboard: React.FC = () => (
  <div className="clinical-scroll h-full overflow-y-auto p-6 lg:p-8">
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="skeleton-shimmer h-7 w-56 rounded-xl" />
          <div className="skeleton-shimmer h-4 w-80 rounded-lg" />
        </div>
        <div className="flex gap-3">
          <div className="skeleton-shimmer h-10 w-36 rounded-2xl" />
          <div className="skeleton-shimmer h-10 w-28 rounded-2xl" />
        </div>
      </div>
      <div className="card-soft rounded-2xl p-4">
        <div className="skeleton-shimmer h-5 w-2/3 rounded-lg" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="card-soft space-y-3 rounded-3xl p-5">
            <div className="skeleton-shimmer h-4 w-24 rounded-lg" />
            <div className="skeleton-shimmer h-9 w-28 rounded-xl" />
            <div className="skeleton-shimmer h-3.5 w-36 rounded-lg" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-5 xl:grid-cols-12">
        <div className="card-soft h-72 rounded-3xl p-6 xl:col-span-7">
          <div className="skeleton-shimmer h-full w-full rounded-2xl" />
        </div>
        <div className="card-soft h-72 rounded-3xl p-6 xl:col-span-5">
          <div className="skeleton-shimmer h-full w-full rounded-2xl" />
        </div>
      </div>
    </div>
  </div>
);

export const SkeletonCohortList: React.FC = () => (
  <div className="grid grid-cols-1 gap-5">
    {[0, 1, 2].map((i) => (
      <div key={i} className="card-soft space-y-4 rounded-3xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="skeleton-shimmer h-6 w-48 rounded-xl" />
            <div className="skeleton-shimmer h-4 w-64 rounded-lg" />
          </div>
          <div className="flex gap-2.5">
            <div className="skeleton-shimmer h-10 w-32 rounded-2xl" />
            <div className="skeleton-shimmer h-10 w-24 rounded-2xl" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((j) => (
            <div key={j} className="skeleton-shimmer h-20 rounded-2xl" />
          ))}
        </div>
      </div>
    ))}
  </div>
);

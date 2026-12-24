/** Flat Clinical Data Primitives — BrandMark, Solid ScoreRing, Minimal Sparkline & Quiet Skeletons */
import React from "react";

interface BrandMarkProps {
  color?: string;
  size?: number;
}

/** Flat monochrome geometric medical-record & pulse glyph (no gradient tile, no glow) */
export const BrandMark: React.FC<BrandMarkProps> = ({ color = "#0F766E", size = 24 }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    className="shrink-0"
  >
    <rect x="2" y="2" width="20" height="20" rx="5" fill={color} />
    <path
      d="M6 12H9.2L10.8 8.5L13.2 15.5L14.8 12H18"
      stroke="#FFFFFF"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
);

interface ScoreRingProps {
  score: number;
  size?: number;
  strokeWidth?: number;
  riskLevel?: string;
  showLabel?: boolean;
}

/** Solid-stroke score ring reserved for the Report clinical score moment (zero gradient, zero drop-shadow) */
export const ScoreRing: React.FC<ScoreRingProps> = ({
  score,
  size = 64,
  strokeWidth = 5,
  riskLevel,
  showLabel = false,
}) => {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped / 100);

  const isHighRisk = riskLevel === "HIGH" || clamped < 60;
  const isMediumRisk = !isHighRisk && (riskLevel === "MEDIUM" || clamped < 80);

  const [strokeColor, textCls] = isHighRisk
    ? ["#DC2626", "text-[#DC2626]"]
    : isMediumRisk
    ? ["#B45309", "text-[#B45309]"]
    : ["var(--accent)", "role-accent-text"];

  const fontSizeClass = size >= 76 ? "text-xl" : size >= 52 ? "text-sm" : "text-xs";

  return (
    <div
      className="relative inline-flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
      aria-label={`综合健康评分 ${Math.round(clamped)} 分`}
    >
      <svg width={size} height={size} className="-rotate-90">
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="rgba(15, 23, 42, 0.08)"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{ transition: "stroke-dashoffset 500ms cubic-bezier(0.22, 1, 0.36, 1)" }}
        />
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className={`font-mono tabular-nums font-medium leading-none ${fontSizeClass} ${textCls}`}>
          {Math.round(clamped)}
        </span>
        {showLabel && <span className="mt-1 text-xs text-[#64748B]">分</span>}
      </div>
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

/** Crisp flat trend line without gradient fill, with optional clinical threshold tick */
export const MiniSparkline: React.FC<MiniSparklineProps> = ({
  values,
  threshold,
  color = "#0F172A",
  width = 104,
  height = 28,
}) => {
  if (values.length < 2) {
    return (
      <div style={{ width, height }} className="flex items-center text-xs text-[#64748B]">
        暂无趋势
      </div>
    );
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

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
    .join(" ");
  const lastPt = points[points.length - 1];
  const thresholdY =
    threshold !== undefined ? padY + plotH - ((threshold - minVal) / range) * plotH : null;

  return (
    <svg width={width} height={height} className="shrink-0 overflow-visible">
      {thresholdY !== null && (
        <line
          x1={padX}
          y1={thresholdY}
          x2={width - padX}
          y2={thresholdY}
          stroke="rgba(220, 38, 38, 0.45)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
      )}
      <path
        d={linePath}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={lastPt.x} cy={lastPt.y} r="2.5" fill={color} />
    </svg>
  );
};

export const SkeletonDashboard: React.FC = () => (
  <div className="clinical-scroll h-full overflow-y-auto p-6 lg:p-8">
    <div className="mx-auto max-w-[1440px] space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <div className="skeleton-block h-7 w-52 rounded-md" />
          <div className="skeleton-block h-4 w-80 rounded-md" />
        </div>
        <div className="flex gap-3">
          <div className="skeleton-block h-9 w-36 rounded-lg" />
          <div className="skeleton-block h-9 w-24 rounded-lg" />
        </div>
      </div>
      <div className="surface-card rounded-xl p-4">
        <div className="skeleton-block h-4 w-2/3 rounded-md" />
      </div>
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="surface-card space-y-3 rounded-xl p-5">
            <div className="skeleton-block h-4 w-24 rounded-md" />
            <div className="skeleton-block h-8 w-28 rounded-md" />
            <div className="skeleton-block h-3 w-36 rounded-md" />
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        <div className="surface-card h-72 rounded-xl p-6 xl:col-span-8">
          <div className="skeleton-block h-full w-full rounded-lg" />
        </div>
        <div className="surface-card h-72 rounded-xl p-6 xl:col-span-4">
          <div className="skeleton-block h-full w-full rounded-lg" />
        </div>
      </div>
    </div>
  </div>
);

export const SkeletonCohortList: React.FC = () => (
  <div className="space-y-4">
    {[0, 1, 2].map((i) => (
      <div key={i} className="surface-card space-y-4 rounded-xl p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-2">
            <div className="skeleton-block h-6 w-48 rounded-md" />
            <div className="skeleton-block h-4 w-64 rounded-md" />
          </div>
          <div className="flex gap-2">
            <div className="skeleton-block h-9 w-28 rounded-lg" />
            <div className="skeleton-block h-9 w-24 rounded-lg" />
          </div>
        </div>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((j) => (
            <div key={j} className="skeleton-block h-16 rounded-lg" />
          ))}
        </div>
      </div>
    ))}
  </div>
);

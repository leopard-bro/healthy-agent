/** Quiet Clinical Paper Toast Stack — Flat Surface, Solid Semantic Accents, Single Easing Curve */
import React from "react";
import { AlertTriangle, CheckCircle2, Info, X, XCircle } from "lucide-react";
import type { ToastItem } from "../../services/types";

interface Props {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

const TONE_CONFIG: Record<
  ToastItem["tone"],
  {
    icon: React.ComponentType<{ className?: string; strokeWidth?: number | string }>;
    iconCls: string;
    barCls: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconCls: "text-[#15803D]",
    barCls: "bg-[#15803D]",
  },
  info: {
    icon: Info,
    iconCls: "text-[#525856]",
    barCls: "bg-[#161918]",
  },
  warning: {
    icon: AlertTriangle,
    iconCls: "text-[#B45309]",
    barCls: "bg-[#B45309]",
  },
  error: {
    icon: XCircle,
    iconCls: "text-[#DC2626]",
    barCls: "bg-[#DC2626]",
  },
};

export const ToastContainer: React.FC<Props> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed left-1/2 top-16 z-50 flex w-96 max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col gap-2"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const cfg = TONE_CONFIG[t.tone] || TONE_CONFIG.info;
        const Icon = cfg.icon;
        return (
          <div
            key={t.id}
            className="surface-panel animate-toast-in pointer-events-auto relative overflow-hidden rounded-xl px-4 py-3"
          >
            <div className="flex items-start gap-3">
              <div className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center ${cfg.iconCls}`}>
                <Icon className="h-4 w-4" strokeWidth={1.5} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-medium text-[#161918]">{t.title}</div>
                {t.description && (
                  <p className="mt-0.5 text-xs leading-5 text-[#525856]">{t.description}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[#6A716E] transition-colors duration-150 hover:bg-[#F3F3F0] hover:text-[#161918] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#161918]"
                aria-label="关闭通知"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <div className={`animate-progress-shrink absolute bottom-0 left-0 right-0 h-0.5 ${cfg.barCls}`} />
          </div>
        );
      })}
    </div>
  );
};

/** Global Frosted Glass Toast Notification Stack */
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
    icon: React.ComponentType<{ className?: string }>;
    iconWrap: string;
    ring: string;
    bar: string;
  }
> = {
  success: {
    icon: CheckCircle2,
    iconWrap: "bg-emerald-500/15 text-emerald-600",
    ring: "ring-emerald-300/60",
    bar: "bg-gradient-to-r from-emerald-500 to-teal-500",
  },
  info: {
    icon: Info,
    iconWrap: "bg-sky-500/15 text-sky-600",
    ring: "ring-sky-300/60",
    bar: "bg-gradient-to-r from-sky-500 to-cyan-500",
  },
  warning: {
    icon: AlertTriangle,
    iconWrap: "bg-amber-500/15 text-amber-600",
    ring: "ring-amber-300/60",
    bar: "bg-gradient-to-r from-amber-500 to-orange-500",
  },
  error: {
    icon: XCircle,
    iconWrap: "bg-rose-500/15 text-rose-600",
    ring: "ring-rose-300/60",
    bar: "bg-gradient-to-r from-rose-500 to-pink-500",
  },
};

export const ToastContainer: React.FC<Props> = ({ toasts, onDismiss }) => {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed left-1/2 top-20 z-50 flex w-96 max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-col gap-2.5"
      aria-live="polite"
    >
      {toasts.map((t) => {
        const cfg = TONE_CONFIG[t.tone] || TONE_CONFIG.info;
        const Icon = cfg.icon;
        return (
          <div
            key={t.id}
            className={`animate-toast-in pointer-events-auto relative overflow-hidden rounded-2xl border border-white/90 bg-white/85 p-3.5 shadow-xl shadow-slate-900/10 ring-1 backdrop-blur-xl ${cfg.ring}`}
          >
            <div className="flex items-start gap-3">
              <div className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${cfg.iconWrap}`}>
                <Icon className="h-4.5 w-4.5" />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="text-sm font-semibold text-slate-900">{t.title}</div>
                {t.description && <p className="mt-0.5 text-xs leading-relaxed text-slate-500">{t.description}</p>}
              </div>
              <button
                type="button"
                onClick={() => onDismiss(t.id)}
                className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100/80 hover:text-slate-700"
                aria-label="关闭通知"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className={`animate-progress-shrink absolute bottom-0 left-0 right-0 h-0.5 ${cfg.bar}`} />
          </div>
        );
      })}
    </div>
  );
};

import React, { useState } from "react";
import { Check, AlertTriangle, Info, X } from "lucide-react";
import { useToast } from "../context/ToastContext";

export const ToastStack: React.FC = () => {
  const { toasts, removeToast } = useToast();
  const [isHovered, setIsHovered] = useState(false);

  if (toasts.length === 0) return null;

  return (
    <aside
      aria-label="Notifications"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 flex flex-col items-end pointer-events-none"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      onFocus={() => setIsHovered(true)}
      onBlur={() => setIsHovered(false)}
    >
      <div className="relative pointer-events-auto flex flex-col-reverse gap-2">
        {toasts.map((toast, index) => {
          // index 0 is oldest, index toasts.length - 1 is newest
          const reverseIndex = toasts.length - 1 - index; // 0 for newest, 1 for second, 2 for third

          // In stacked mode: newest is translateY(0), scale 1. Older ones peek above or behind
          const stackedStyle: React.CSSProperties = isHovered
            ? {
                transform: "translateY(0) scale(1)",
                opacity: 1,
                zIndex: 30 - reverseIndex,
                transition: "all 200ms cubic-bezier(0.16, 1, 0.3, 1)",
              }
            : {
                transform: `translateY(${reverseIndex * -8}px) scale(${1 - reverseIndex * 0.05})`,
                opacity: 1 - reverseIndex * 0.15,
                zIndex: 30 - reverseIndex,
                transition: "all 200ms cubic-bezier(0.16, 1, 0.3, 1)",
              };

          return (
            <div
              key={toast.id}
              role="status"
              style={stackedStyle}
              data-tone={toast.type}
              className="studio-toast w-80 max-w-[calc(100vw-2.5rem)] rounded-xl bg-studio-paper text-studio-ink border border-studio-line p-3 shadow-2xl flex items-start gap-3 select-none"
            >
              {/* Type Icon */}
              <div className="shrink-0 mt-0.5">
                {toast.type === "success" || toast.type === "copied" ? (
                  <div className="w-5 h-5 rounded-md bg-studio-yellow/10 border border-studio-blue/30 flex items-center justify-center text-studio-blue">
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                  </div>
                ) : toast.type === "error" ? (
                  <div className="w-5 h-5 rounded-md bg-rose-500/10 border border-rose-500/30 flex items-center justify-center text-rose-700">
                    <AlertTriangle className="w-3.5 h-3.5 stroke-[2.5]" />
                  </div>
                ) : (
                  <div className="w-5 h-5 rounded-md bg-white/5 border border-white/10 flex items-center justify-center text-studio-muted">
                    <Info className="w-3.5 h-3.5 stroke-[2.5]" />
                  </div>
                )}
              </div>

              {/* Text */}
              <div className="flex-1 min-w-0 pr-1">
                <div className="text-xs font-semibold text-studio-ink leading-snug truncate">
                  {toast.title}
                </div>
                {toast.description && (
                  <div className="text-[11px] text-studio-muted leading-relaxed mt-0.5 font-mono line-clamp-2">
                    {toast.description}
                  </div>
                )}
              </div>

              {/* Close Button */}
              <button
                type="button"
                onClick={() => removeToast(toast.id)}
                className="shrink-0 p-1 text-studio-muted hover:text-studio-ink rounded-md hover:bg-studio-paper transition-colors"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}
      </div>
    </aside>
  );
};

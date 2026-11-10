import React, { useState, useRef, useEffect } from "react";
import { Copy, Check } from "lucide-react";
import { useToast } from "../context/ToastContext";

export interface CopyFieldProps {
  value: string;
  label?: string;
  className?: string;
  truncate?: boolean;
}

export const CopyField: React.FC<CopyFieldProps> = ({
  value,
  label,
  className = "",
  truncate = true,
}) => {
  const [copied, setCopied] = useState(false);
  const { addToast } = useToast();
  const resetTimer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(resetTimer.current), []);

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      addToast("Copied to clipboard", { type: "copied" });
      clearTimeout(resetTimer.current);
      resetTimer.current = setTimeout(() => setCopied(false), 2000);
    } catch {
      addToast("Couldn’t copy to clipboard", { type: "error" });
    }
  };

  return (
    <button
      type="button"
      aria-label={label ? `Copy ${label}` : "Copy"}
      data-copied={copied}
      onClick={handleCopy}
      className={`studio-copy group relative inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/10 hover:bg-black/15 border border-studio-line text-xs font-mono transition-colors cursor-pointer select-none ${className}`}
      title={value}
    >
      {label && <span className="text-studio-muted font-medium">{label}:</span>}
      <span
        className={`text-studio-ink ${truncate ? "truncate max-w-[220px]" : ""}`}
      >
        {value}
      </span>
      <span className="shrink-0" aria-hidden="true">
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-600 animate-in zoom-in-75 duration-150" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </span>
    </button>
  );
};

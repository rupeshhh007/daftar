import React, { useState } from "react";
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

  const handleCopy = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      addToast("Copied to clipboard", { type: "copied" });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  };

  return (
    <div
      onClick={handleCopy}
      className={`group relative inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-black/10 hover:bg-black/15 border border-[#DDD9CF] text-xs font-mono transition-colors cursor-pointer select-none ${className}`}
      title={value}
    >
      {label && <span className="text-[#8C887E] font-medium">{label}:</span>}
      <span className={`text-[#111310] ${truncate ? "truncate max-w-[220px]" : ""}`}>
        {value}
      </span>
      <button
        type="button"
        aria-label="Copy"
        className="p-0.5 rounded text-[#8C887E] group-hover:text-[#111310] transition-colors shrink-0"
      >
        {copied ? (
          <Check className="w-3.5 h-3.5 text-emerald-600 animate-in zoom-in-75 duration-150" />
        ) : (
          <Copy className="w-3.5 h-3.5" />
        )}
      </button>
    </div>
  );
};

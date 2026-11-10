import React, { useState, useEffect, useRef } from "react";
import { Trash2, X, Check } from "lucide-react";

export interface InlineConfirmProps {
  onConfirm: () => void | Promise<void>;
  confirmText?: string;
  cancelText?: string;
  idleText?: string;
  className?: string;
  iconOnly?: boolean;
}

export const InlineConfirm: React.FC<InlineConfirmProps> = ({
  onConfirm,
  confirmText = "Delete?",
  cancelText = "Cancel",
  idleText = "Delete",
  className = "",
  iconOnly = false,
}) => {
  const [isConfirming, setIsConfirming] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  // Click outside to cancel confirming state
  useEffect(() => {
    if (!isConfirming) return;
    const handleOutsideClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsConfirming(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [isConfirming]);

  const handleConfirmClick = async (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsLoading(true);
    try {
      await onConfirm();
    } finally {
      setIsLoading(false);
      setIsConfirming(false);
    }
  };

  const handleCancelClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsConfirming(false);
  };

  const handleInitialClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    setIsConfirming(true);
  };

  return (
    <div ref={containerRef} className={`inline-flex items-center gap-1 text-xs ${className}`}>
      {!isConfirming ? (
        <button
          type="button"
          onClick={handleInitialClick}
          className="inline-flex items-center gap-1.5 px-2 py-1 rounded-md text-studio-muted hover:text-rose-600 hover:bg-rose-50 transition-colors"
          title="Delete"
        >
          <Trash2 className="w-3.5 h-3.5" />
          {!iconOnly && <span>{idleText}</span>}
        </button>
      ) : (
        <div className="inline-flex items-center gap-1 bg-white border border-rose-200 rounded-lg p-0.5 shadow-sm animate-in fade-in duration-150">
          <button
            type="button"
            disabled={isLoading}
            onClick={handleConfirmClick}
            className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-600 hover:bg-rose-700 text-studio-ink transition-colors flex items-center gap-1"
          >
            <Check className="w-3 h-3 stroke-[3]" />
            <span>{confirmText}</span>
          </button>
          <button
            type="button"
            disabled={isLoading}
            onClick={handleCancelClick}
            className="p-1 rounded text-studio-muted hover:text-studio-ink hover:bg-studio-surface transition-colors"
            title={cancelText}
          >
            <X className="w-3 h-3" />
          </button>
        </div>
      )}
    </div>
  );
};

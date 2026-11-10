import React, { useState } from "react";
import {
  ShieldAlert,
  Terminal,
  Check,
  X,
  ChevronDown,
  ChevronUp,
  Copy,
  Lock,
} from "lucide-react";
import type { ToolApprovalResponse } from "../types";
import { useToast } from "../context/ToastContext";

export interface AccessRequestCardProps {
  pendingApproval: ToolApprovalResponse;
  onDecide: (approvalId: string, decision: "approve" | "deny") => Promise<void>;
  isSubmitting?: boolean;
  className?: string;
}

export const AccessRequestCard: React.FC<AccessRequestCardProps> = ({
  pendingApproval,
  onDecide,
  isSubmitting = false,
  className = "",
}) => {
  const [isExpanded, setIsExpanded] = useState(true);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { addToast } = useToast();

  const commandText = pendingApproval.command
    ? Array.isArray(pendingApproval.command)
      ? pendingApproval.command.join(" ")
      : String(pendingApproval.command)
    : "";

  const handleCopy = async () => {
    if (!commandText) return;
    try {
      await navigator.clipboard.writeText(commandText);
      setCopiedCmd(true);
      addToast("Command copied to clipboard", { type: "copied" });
      setTimeout(() => setCopiedCmd(false), 2000);
    } catch {}
  };

  const handleDecision = async (decision: "approve" | "deny") => {
    setError(null);
    try {
      await onDecide(pendingApproval.id, decision);
      addToast(`Action ${decision === "approve" ? "approved" : "denied"}`, {
        type: decision === "approve" ? "success" : "info",
      });
    } catch (err) {
      setError((err as Error).message || `Failed to submit ${decision}`);
      addToast(`Error: ${(err as Error).message}`, { type: "error" });
    }
  };

  return (
    <div
      className={`access-slip rounded-2xl bg-studio-paper border-2 border-studio-blue text-studio-ink shadow-xl overflow-hidden transition-all duration-200 select-none ${className}`}
    >
      {/* Top Header Pill / Bar */}
      <div
        onClick={() => setIsExpanded((prev) => !prev)}
        className="px-4 py-3 bg-studio-paper border-b border-studio-line flex items-center justify-between cursor-pointer hover:bg-studio-paper transition-colors"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-6 h-6 rounded-lg bg-studio-yellow/20 border border-studio-blue/40 flex items-center justify-center text-studio-blue shrink-0">
            <ShieldAlert className="w-3.5 h-3.5" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-studio-ink tracking-tight">
                Codex Access Request
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-studio-yellow text-studio-ink font-bold">
                APPROVAL REQUIRED
              </span>
            </div>
            <p className="text-[11px] text-studio-muted font-mono truncate">
              {pendingApproval.reason ||
                "Operator approval required for tool command execution."}
            </p>
          </div>
        </div>

        <button
          type="button"
          aria-label={
            isExpanded ? "Collapse access request" : "Expand access request"
          }
          className="p-1 rounded-md text-studio-muted hover:text-studio-ink shrink-0 ml-2"
        >
          {isExpanded ? (
            <ChevronUp className="w-4 h-4" />
          ) : (
            <ChevronDown className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Expanded Content */}
      {isExpanded && (
        <div className="p-4 space-y-3.5 animate-in fade-in duration-150">
          {/* Target Command Block */}
          {commandText && (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[10px] font-mono text-studio-muted uppercase">
                <span className="flex items-center gap-1.5 text-studio-blue font-bold">
                  <Terminal className="w-3 h-3" />
                  <span>Command</span>
                </span>
                <button
                  type="button"
                  onClick={handleCopy}
                  className="hover:text-studio-ink flex items-center gap-1 transition-colors"
                >
                  {copiedCmd ? (
                    <Check className="w-3 h-3 text-[#2BB864]" />
                  ) : (
                    <Copy className="w-3 h-3" />
                  )}
                  <span>{copiedCmd ? "Copied" : "Copy"}</span>
                </button>
              </div>

              <div className="bg-studio-paper border border-studio-line rounded-xl p-3 font-mono text-xs text-studio-blue select-all break-all leading-relaxed shadow-inner">
                {commandText}
              </div>
            </div>
          )}

          {/* Working directory & restriction context */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] font-mono text-studio-muted">
            {pendingApproval.cwd && (
              <div className="truncate bg-studio-paper px-2.5 py-1.5 rounded-lg border border-studio-line">
                cwd: {pendingApproval.cwd}
              </div>
            )}
            <div className="flex items-center gap-1.5 bg-studio-paper px-2.5 py-1.5 rounded-lg border border-studio-line text-studio-muted">
              <Lock className="w-3 h-3 text-[#2BB864]" />
              <span>Isolated worktree · Network disabled</span>
            </div>
          </div>

          {error && (
            <div className="text-xs text-rose-700 bg-rose-50/40 border border-rose-800 rounded-lg p-2 font-mono">
              {error}
            </div>
          )}

          {/* Explicit Deliberate Decision Actions */}
          <div className="pt-1 flex items-center gap-3">
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleDecision("approve")}
              className="flex-1 py-2 px-4 rounded-xl bg-studio-yellow hover:bg-studio-yellow text-studio-ink font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-md active:scale-95 cursor-pointer disabled:opacity-50"
            >
              <Check className="w-4 h-4 stroke-[3]" />
              <span>Approve</span>
            </button>

            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleDecision("deny")}
              className="py-2 px-4 rounded-xl bg-transparent hover:bg-rose-500/10 border border-rose-500/30 hover:border-rose-500/60 text-rose-700 font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer disabled:opacity-50"
            >
              <X className="w-4 h-4 stroke-[2.5]" />
              <span>Deny</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

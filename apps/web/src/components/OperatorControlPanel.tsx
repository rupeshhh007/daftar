import React, { useState } from "react";
import { AlertCircle, ShieldCheck, Terminal, ArrowRight, Copy, Check } from "lucide-react";
import type { ToolApprovalResponse } from "../types";

export interface OperatorControlPanelProps {
  pendingApproval: ToolApprovalResponse | null;
  resolvedApprovals?: ToolApprovalResponse[];
  mode?: "read_only" | "workspace_write";
  isSubmittingDecision?: boolean;
  onDecide: (approvalId: string, decision: "approve" | "deny") => Promise<void>;
  className?: string;
}

export const OperatorControlPanel: React.FC<OperatorControlPanelProps> = ({
  pendingApproval,
  resolvedApprovals = [],
  mode = "workspace_write",
  isSubmittingDecision = false,
  onDecide,
  className = "",
}) => {
  const [decisionError, setDecisionError] = useState<string | null>(null);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const handleDecision = async (decision: "approve" | "deny") => {
    if (!pendingApproval) return;
    setDecisionError(null);
    try {
      await onDecide(pendingApproval.id, decision);
    } catch (err) {
      setDecisionError((err as Error).message || `Failed to submit ${decision} decision`);
    }
  };

  const commandText = pendingApproval?.command
    ? Array.isArray(pendingApproval.command)
      ? pendingApproval.command.join(" ")
      : String(pendingApproval.command)
    : "";

  const handleCopyCommand = () => {
    if (!commandText) return;
    navigator.clipboard.writeText(commandText);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2000);
  };

  return (
    <div className={`space-y-4 font-sans ${className}`}>
      {/* 1. Unmistakable Solid Chartreuse Operator Approval Card matching Reference 02 */}
      {pendingApproval ? (
        <div className="bg-[#D2F832] text-[#111310] p-4 sm:p-5 rounded-2xl shadow-xl border border-[#BDE026] flex flex-col justify-between animate-in fade-in duration-200">
          <div>
            <div className="flex items-center justify-between text-[10px] font-mono font-bold tracking-wider uppercase mb-1.5">
              <span className="flex items-center gap-1.5 text-[#111310]">
                <span className="w-2 h-2 rounded-full bg-[#111310] animate-ping" />
                <span>Approval Required</span>
              </span>
              <span className="px-1.5 py-0.5 rounded bg-[#111310]/10 text-[#111310] font-mono text-[10px]">
                #{pendingApproval.id.slice(-4)}
              </span>
            </div>

            <h3 className="font-serif text-2xl font-bold tracking-tight leading-tight mb-1 text-[#111310]">
              Needs your decision
            </h3>

            <p className="text-xs text-[#111310]/80 leading-relaxed mb-3">
              {pendingApproval.reason ||
                "Codex requests operator permission to execute an action inside its isolated worktree."}
            </p>

            {/* Target Command Block in Dark Contrast */}
            {commandText && (
              <div className="bg-[#111310] text-white p-3 rounded-xl mb-3 space-y-1 font-mono shadow-inner">
                <div className="flex items-center justify-between text-[10px] text-[#8C887E] select-none">
                  <div className="flex items-center gap-1.5 uppercase font-bold text-[#D2F832]">
                    <Terminal className="w-3 h-3 text-[#D2F832]" />
                    <span>Command</span>
                  </div>
                  <button
                    type="button"
                    onClick={handleCopyCommand}
                    className="text-[#D2F832] hover:underline flex items-center gap-1 text-[10px]"
                  >
                    {copiedCmd ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                    <span>{copiedCmd ? "Copied" : "Copy"}</span>
                  </button>
                </div>
                <div className="text-xs font-bold text-[#D2F832] select-all break-all leading-relaxed">
                  {commandText}
                </div>
              </div>
            )}

            {/* Working directory note */}
            {pendingApproval.cwd && (
              <div className="text-[11px] font-mono text-[#111310]/80 mb-3 truncate" title={pendingApproval.cwd}>
                cwd: {pendingApproval.cwd}
              </div>
            )}

            {decisionError && (
              <div className="mb-3 p-2.5 rounded-xl bg-rose-950/20 border border-rose-900/40 text-rose-900 text-xs flex items-center gap-2">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                <span>{decisionError}</span>
              </div>
            )}
          </div>

          {/* Action Decision Buttons */}
          <div className="space-y-2 pt-2">
            <button
              type="button"
              disabled={isSubmittingDecision}
              onClick={() => handleDecision("approve")}
              className="w-full py-2.5 rounded-xl bg-[#111310] hover:bg-black active:scale-[0.98] text-[#D2F832] text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-md"
            >
              <span>Approve</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>

            <button
              type="button"
              disabled={isSubmittingDecision}
              onClick={() => handleDecision("deny")}
              className="w-full py-1 text-xs font-semibold text-[#111310]/70 hover:text-[#111310] transition-colors text-center disabled:opacity-50"
            >
              <span>Deny</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-2xl bg-[#161814] border border-[#282B24] p-4 text-xs text-[#8C887E]">
          <div className="flex items-center gap-2 text-[#EDEBE6] font-bold mb-1">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Human-in-the-Loop Operator Guard</span>
          </div>
          <p className="leading-relaxed text-[#6E6B63]">
            No approvals currently waiting. When Codex requests command or file execution, explicit approval controls appear here.
          </p>

          {resolvedApprovals.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#282B24] space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E]">
                Recent decisions ({resolvedApprovals.length})
              </div>
              {resolvedApprovals.slice(-3).map((a) => (
                <div key={a.id} className="flex items-center justify-between text-[11px] py-1 font-mono">
                  <span className="truncate max-w-[140px] text-[#EDEBE6]/80">
                    {a.command ? (Array.isArray(a.command) ? a.command[0] : a.command) : "File change"}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-sans font-bold ${
                      a.state === "APPROVED"
                        ? "bg-emerald-950/60 text-emerald-400 border border-emerald-800/40"
                        : "bg-rose-950/60 text-rose-400 border border-rose-800/40"
                    }`}
                  >
                    {a.state}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. Session Limits Card matching Reference 02 / 03 */}
      <div className="rounded-2xl bg-[#161814] border border-[#282B24] p-4">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#8C887E] mb-3">
          Session Limits
        </div>
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8C887E]">Concurrent agents</span>
            <span className="font-mono font-bold text-[#EDEBE6]">1</span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8C887E]">Network tools</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#20231D] text-[#8C887E] border border-[#282B24]">
              Disabled
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8C887E]">Git push / deploy</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#20231D] text-[#8C887E] border border-[#282B24]">
              Disabled
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8C887E]">Mode</span>
            <span className="font-mono text-xs font-bold text-[#D2F832]">
              {mode === "workspace_write" ? "Isolated write" : "Read only"}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Brand Editorial Stamp matching Reference 02 / 03 */}
      <div className="p-4 rounded-2xl border border-[#282B24] bg-gradient-to-b from-[#181A16] to-[#131511]">
        <div className="font-serif text-xl font-bold tracking-tight text-[#EDEBE6] leading-snug">
          Your code.
          <br />
          <span className="text-[#D2F832]">Your decisions.</span>
        </div>
        <p className="text-[11px] text-[#6E6B63] mt-1 font-sans">
          Milestone 1 strict human-in-the-loop guarantee.
        </p>
      </div>
    </div>
  );
};

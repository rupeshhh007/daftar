import React, { useState } from "react";
import { AlertCircle, ShieldCheck, Terminal, ArrowRight, X } from "lucide-react";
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

  return (
    <div className={`space-y-4 font-sans ${className}`}>
      {/* 1. Approval Required Card */}
      {pendingApproval ? (
        <div className="rounded-xl bg-[#141722] border-2 border-[#d2f832]/60 p-4 shadow-xl relative overflow-hidden animate-in fade-in duration-200">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-[#d2f832]">
              <span className="w-2 h-2 rounded-full bg-[#d2f832] animate-ping" />
              <span>Approval Required</span>
            </div>
            <span className="text-[11px] font-mono px-2 py-0.5 rounded bg-[#1e2333] text-[#8d93a5] border border-[#2a3045]">
              #{pendingApproval.id.slice(-4)}
            </span>
          </div>

          <h3 className="text-base font-bold text-[#edebe6] mb-1">
            {pendingApproval.request_method === "executeCommand" || commandText
              ? "Run tool command?"
              : "Approve file modification?"}
          </h3>

          <p className="text-xs text-[#8d93a5] leading-relaxed mb-3">
            {pendingApproval.reason ||
              "Codex requests operator permission to execute an action inside its isolated worktree."}
          </p>

          {/* Target Command Block */}
          {commandText && (
            <div className="rounded-lg bg-[#0c0e14] border border-[#222738] p-3 mb-2 font-mono text-xs">
              <div className="flex items-center gap-1.5 text-[10px] text-[#5a627a] uppercase font-bold mb-1 select-none">
                <Terminal className="w-3 h-3 text-[#d2f832]" />
                <span>Command</span>
              </div>
              <div className="text-[#edebe6] select-all break-all leading-relaxed font-semibold">
                {commandText}
              </div>
            </div>
          )}

          {/* Working directory note */}
          {pendingApproval.cwd && (
            <div className="text-[11px] font-mono text-[#5a627a] mb-4 truncate" title={pendingApproval.cwd}>
              cwd: {pendingApproval.cwd}
            </div>
          )}

          {decisionError && (
            <div className="mb-3 p-2 rounded bg-red-950/40 border border-red-800/60 text-red-300 text-xs flex items-center gap-2">
              <AlertCircle className="w-3.5 h-3.5 shrink-0" />
              <span>{decisionError}</span>
            </div>
          )}

          {/* Action Decision Buttons */}
          <div className="grid grid-cols-2 gap-2.5 pt-1">
            <button
              type="button"
              disabled={isSubmittingDecision}
              onClick={() => handleDecision("deny")}
              className="px-4 py-2.5 rounded-lg border border-[#32394e] bg-[#1a1e2d] hover:bg-[#22273b] active:scale-[0.98] text-xs font-bold text-[#edebe6] transition-all disabled:opacity-50 flex items-center justify-center gap-1.5"
            >
              <X className="w-3.5 h-3.5 text-rose-400" />
              <span>Deny</span>
            </button>

            <button
              type="button"
              disabled={isSubmittingDecision}
              onClick={() => handleDecision("approve")}
              className="px-4 py-2.5 rounded-lg bg-[#d2f832] hover:bg-[#c1e828] active:scale-[0.98] text-[#0c0e14] text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 shadow-md"
            >
              <span>Approve</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
            </button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl bg-[#12141c] border border-[#1e2333] p-4 text-xs text-[#8d93a5]">
          <div className="flex items-center gap-2 text-[#edebe6] font-bold mb-1">
            <ShieldCheck className="w-4 h-4 text-emerald-400" />
            <span>Human-in-the-Loop Operator Guard</span>
          </div>
          <p className="leading-relaxed text-[#5a627a]">
            No approvals currently waiting. When Codex requests command or file execution, explicit approval controls appear here.
          </p>

          {resolvedApprovals.length > 0 && (
            <div className="mt-3 pt-3 border-t border-[#1e2333] space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[#5a627a]">
                Recent decisions ({resolvedApprovals.length})
              </div>
              {resolvedApprovals.slice(-3).map((a) => (
                <div key={a.id} className="flex items-center justify-between text-[11px] py-1 font-mono">
                  <span className="truncate max-w-[140px] text-[#8d93a5]">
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

      {/* 2. Session Limits Card matching Reference 03 */}
      <div className="rounded-xl bg-[#12141c] border border-[#1e2333] p-4">
        <div className="text-[10px] font-bold uppercase tracking-wider text-[#8d93a5] mb-3">
          Session Limits
        </div>
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8d93a5]">Concurrent agents</span>
            <span className="font-mono font-bold text-[#edebe6]">1</span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8d93a5]">Network tools</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#1c202d] text-[#8d93a5]">
              Disabled
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8d93a5]">Git push / deploy</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-[#1c202d] text-[#8d93a5]">
              Disabled
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-[#8d93a5]">Mode</span>
            <span className="font-mono text-xs font-bold text-[#d2f832]">
              {mode === "workspace_write" ? "Isolated write" : "Read only"}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Brand Editorial Stamp matching Reference 03 */}
      <div className="p-4 rounded-xl border border-[#1a1d28] bg-gradient-to-b from-[#10121a] to-[#0c0d12]">
        <div className="font-sans text-xl font-bold tracking-tight text-[#edebe6]/80 leading-snug">
          Your code.
          <br />
          <span className="text-[#d2f832]">Your decisions.</span>
        </div>
      </div>
    </div>
  );
};

import React from "react";
import { ShieldCheck } from "lucide-react";
import type { ToolApprovalResponse } from "../types";
import { AccessRequestCard } from "./AccessRequestCard";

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
  return (
    <div className={`space-y-4 font-sans ${className}`}>
      {/* 1. Bencho-style Access Request Card for Operator Gate */}
      {pendingApproval ? (
        <AccessRequestCard
          pendingApproval={pendingApproval}
          onDecide={onDecide}
          isSubmitting={isSubmittingDecision}
        />
      ) : (
        <div className="rounded-2xl bg-studio-paper border border-studio-line p-4 text-xs text-studio-muted">
          <div className="flex items-center gap-2 text-studio-ink font-bold mb-1">
            <ShieldCheck className="w-4 h-4 text-emerald-700" />
            <span>Human-in-the-Loop Operator Guard</span>
          </div>
          <p className="leading-relaxed text-studio-muted">
            No approvals currently waiting. When Codex requests command or file execution, explicit approval controls appear here.
          </p>

          {resolvedApprovals.length > 0 && (
            <div className="mt-3 pt-3 border-t border-studio-line space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-studio-muted">
                Recent decisions ({resolvedApprovals.length})
              </div>
              {resolvedApprovals.slice(-3).map((a) => (
                <div key={a.id} className="flex items-center justify-between text-[11px] py-1 font-mono">
                  <span className="truncate max-w-[140px] text-studio-ink/80">
                    {a.command ? (Array.isArray(a.command) ? a.command[0] : a.command) : "File change"}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded text-[10px] uppercase font-sans font-bold ${
                      a.state === "APPROVED"
                        ? "bg-emerald-50/60 text-emerald-700 border border-emerald-800/40"
                        : "bg-rose-50/60 text-rose-700 border border-rose-800/40"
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
      <div className="rounded-2xl bg-studio-paper border border-studio-line p-4">
        <div className="text-[10px] font-bold uppercase tracking-wider text-studio-muted mb-3">
          Session Limits
        </div>
        <div className="space-y-2 text-xs">
          <div className="flex items-center justify-between py-0.5">
            <span className="text-studio-muted">Concurrent agents</span>
            <span className="font-mono font-bold text-studio-ink">1</span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-studio-muted">Network tools</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-studio-paper text-studio-muted border border-studio-line">
              Disabled
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-studio-muted">Git push / deploy</span>
            <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-studio-paper text-studio-muted border border-studio-line">
              Disabled
            </span>
          </div>
          <div className="flex items-center justify-between py-0.5">
            <span className="text-studio-muted">Mode</span>
            <span className="font-mono text-xs font-bold text-studio-blue">
              {mode === "workspace_write" ? "Isolated write" : "Read only"}
            </span>
          </div>
        </div>
      </div>

      {/* 3. Brand Editorial Stamp matching Reference 02 / 03 */}
      <div className="p-4 rounded-2xl border border-studio-line bg-gradient-to-b from-studio-paper to-studio-paper">
        <div className="font-serif text-xl font-bold tracking-tight text-studio-ink leading-snug">
          Your code.
          <br />
          <span className="text-studio-blue">Your decisions.</span>
        </div>
        <p className="text-[11px] text-studio-muted mt-1 font-sans">
          Milestone 1 strict human-in-the-loop guarantee.
        </p>
      </div>
    </div>
  );
};

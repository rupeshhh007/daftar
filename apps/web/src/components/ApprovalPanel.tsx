import React, { useState, useId } from "react";
import { CheckCircle2, RotateCcw, XCircle, ShieldAlert } from "lucide-react";
import { api, ApiClientError } from "../api/client";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import type { ApprovalDecision } from "../types";

export interface ApprovalPanelProps {
  approvalId?: string;
  expectedVersion?: number;
  onDecisionSubmitted?: (decision: ApprovalDecision) => void;
  theme?: "paper" | "dark";
  showTitle?: boolean;
}

export const ApprovalPanel: React.FC<ApprovalPanelProps> = ({
  approvalId = "70000000-0000-4000-8000-000000000001",
  expectedVersion = 1,
  onDecisionSubmitted,
  theme = "paper",
  showTitle = true,
}) => {
  const { previewMode } = useProjects();
  const { applyEvent, setSnapshot, runSnapshot } = useOffice();

  const feedbackId = useId();
  const [feedback, setFeedback] = useState("");
  const [showFeedbackInput, setShowFeedbackInput] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const handleDecision = async (decision: ApprovalDecision) => {
    setIsSubmitting(true);
    setStatusMessage(null);

    try {
      if (previewMode) {
        // Mock decision in preview mode
        const seq = (runSnapshot?.run.next_seq || 10) + 1;
        applyEvent({
          schema_version: "1",
          event_id: crypto.randomUUID(),
          run_id: runSnapshot?.run.id || "preview-run",
          run_seq: seq,
          type: "approval.resolved",
          agent_id: null,
          occurred_at: new Date().toISOString(),
          payload: {
            decision,
            message:
              decision === "approve"
                ? "Plan approved by user"
                : decision === "request_changes"
                  ? `Changes requested: ${feedback}`
                  : "Plan rejected",
          },
        });

        if (runSnapshot) {
          setSnapshot({
            ...runSnapshot,
            run: {
              ...runSnapshot.run,
              state:
                decision === "approve"
                  ? "PLAN_APPROVED"
                  : decision === "request_changes"
                    ? "QUEUED"
                    : "REJECTED",
            },
          });
        }

        setStatusMessage(
          decision === "approve"
            ? "Plan approved. Planning phase complete."
            : decision === "request_changes"
              ? "Revisions requested. Worker will draft version 2."
              : "Plan rejected.",
        );
        onDecisionSubmitted?.(decision);
        return;
      }

      const idempotencyKey = crypto.randomUUID();
      await api.decideApproval(
        approvalId,
        {
          decision,
          expected_plan_version: expectedVersion,
          feedback: decision === "request_changes" ? feedback.trim() : null,
        },
        idempotencyKey,
      );

      setStatusMessage(`Decision recorded: ${decision}`);
      onDecisionSubmitted?.(decision);
    } catch (err) {
      if (err instanceof ApiClientError && err.isPhaseBNotImplemented) {
        setStatusMessage(
          "Notice: Approval decision endpoint is contracted for Phase B.",
        );
      } else {
        setStatusMessage(`Error: ${(err as Error).message}`);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const isPaper = theme === "paper";

  if (isPaper) {
    return (
      <div
        aria-label="Plan approval"
        className="approval-sheet bg-white border border-studio-line rounded-2xl p-4 sm:p-5 shadow-xs"
      >
        {showTitle && (
          <>
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-studio-line">
              <div className="flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-studio-ink" />
                <h3 className="font-serif text-base font-bold text-studio-ink">
                  Review plan
                </h3>
              </div>
              <span className="px-2 py-0.5 rounded bg-studio-yellow text-studio-ink font-mono text-[10px] font-bold">
                v{expectedVersion} · Pending
              </span>
            </div>
          </>
        )}

        {showFeedbackInput && (
          <div className="mb-4">
            <label
              htmlFor={feedbackId}
              className="block text-xs font-mono text-studio-ink font-semibold mb-1"
            >
              Requested changes
            </label>
            <textarea
              id={feedbackId}
              rows={2}
              value={feedback}
              onChange={(e) => setFeedback(e.target.value)}
              placeholder="Describe the changes…"
              className="w-full px-3 py-2 rounded-lg bg-studio-paper border border-studio-line text-studio-ink text-xs placeholder:text-studio-muted focus:outline-none focus:border-studio-ink focus:bg-white font-sans resize-none transition-colors"
            />
          </div>
        )}

        {statusMessage && (
          <div className="mb-4 p-2.5 rounded-lg bg-studio-paper border border-studio-line text-xs font-mono text-studio-ink">
            {statusMessage}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleDecision("approve")}
            className="px-3.5 py-2 rounded-lg bg-studio-yellow hover:bg-studio-yellow text-studio-ink border border-studio-ink text-xs font-bold flex items-center gap-1.5 transition-all shadow-xs active:scale-95 disabled:opacity-50"
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>Approve Plan</span>
          </button>

          {!showFeedbackInput ? (
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => setShowFeedbackInput(true)}
              className="px-3.5 py-2 rounded-lg bg-white hover:bg-studio-paper border border-studio-line hover:border-studio-ink text-studio-ink text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Request Changes</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={isSubmitting || !feedback.trim()}
              onClick={() => handleDecision("request_changes")}
              className="px-3.5 py-2 rounded-lg bg-studio-paper hover:bg-studio-paper text-studio-ink text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Submit Revisions</span>
            </button>
          )}

          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => handleDecision("reject")}
            className="px-3 py-2 rounded-lg hover:bg-rose-50 text-rose-700 hover:text-rose-900 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 ml-auto"
          >
            <XCircle className="w-3.5 h-3.5" />
            <span>Reject</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="bg-graphite-900 border border-amber-500/30 rounded-xl p-5 shadow-lg shadow-amber-500/5">
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-graphite-750">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-amber-700" />
          <h3 className="text-sm font-semibold text-offwhite">Review plan</h3>
        </div>
        <span className="px-2 py-0.5 rounded bg-amber-500/10 text-amber-700 font-mono text-[10px] font-semibold border border-amber-500/20">
          AWAITING DECISION
        </span>
      </div>

      <p className="text-xs text-offwhite-muted mb-4 font-sans leading-relaxed">
        The Manager and Product Manager have completed the structured plan.
        Review the task breakdown and acceptance criteria before granting
        authorization.
      </p>

      {showFeedbackInput && (
        <div className="mb-4">
          <label
            htmlFor={feedbackId}
            className="block text-xs font-mono text-offwhite-dim mb-1"
          >
            Requested changes
          </label>
          <textarea
            id={feedbackId}
            rows={2}
            value={feedback}
            onChange={(e) => setFeedback(e.target.value)}
            placeholder="Describe the changes…"
            className="w-full px-3 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-amber-400/60 font-sans resize-none"
          />
        </div>
      )}

      {statusMessage && (
        <div className="mb-4 p-2.5 rounded-lg bg-graphite-800 border border-graphite-700 text-xs font-mono text-offwhite-dim">
          {statusMessage}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => handleDecision("approve")}
          className="px-3.5 py-2 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-graphite-950 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>Approve Plan</span>
        </button>

        {!showFeedbackInput ? (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => setShowFeedbackInput(true)}
            className="px-3.5 py-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-700 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Request Changes</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isSubmitting || !feedback.trim()}
            onClick={() => handleDecision("request_changes")}
            className="px-3.5 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 text-graphite-950 text-xs font-semibold flex items-center gap-1.5 transition-colors disabled:opacity-50"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Submit Revisions</span>
          </button>
        )}

        <button
          type="button"
          disabled={isSubmitting}
          onClick={() => handleDecision("reject")}
          className="px-3 py-2 rounded-lg bg-rose-500/10 hover:bg-rose-500/20 border border-rose-500/30 text-rose-700 text-xs font-medium flex items-center gap-1.5 transition-colors disabled:opacity-50 ml-auto"
        >
          <XCircle className="w-3.5 h-3.5" />
          <span>Reject</span>
        </button>
      </div>
    </div>
  );
};

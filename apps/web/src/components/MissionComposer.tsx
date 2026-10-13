import React, { useState } from "react";
import { Send, Sparkles, AlertTriangle } from "lucide-react";
import { api, ApiClientError } from "../api/client";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

export const MissionComposer: React.FC = () => {
  const { currentProject, previewMode, togglePreviewMode } = useProjects();
  const { setSnapshot } = useOffice();

  const [requestText, setRequestText] = useState("");
  const [title, setTitle] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [phaseBNotice, setPhaseBNotice] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!requestText.trim() || !currentProject) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setPhaseBNotice(false);

    try {
      if (previewMode) {
        // Mock instant submission in preview mode
        const snapshot = {
          ...FIXTURE_RUN_SNAPSHOT,
          run: {
            ...FIXTURE_RUN_SNAPSHOT.run,
            id: crypto.randomUUID(),
            title: title || "New Engineering Mission",
            request_text: requestText,
            state: "PLANNING" as const,
          },
        };
        setSnapshot(snapshot);
        setRequestText("");
        setTitle("");
        return;
      }

      const idempotencyKey = crypto.randomUUID();
      const runSnapshot = await api.createRun(
        currentProject.id,
        {
          request_text: requestText.trim(),
          title: title.trim() || undefined,
        },
        idempotencyKey
      );

      setSnapshot(runSnapshot);
      setRequestText("");
      setTitle("");
    } catch (err) {
      if (err instanceof ApiClientError && err.isPhaseBNotImplemented) {
        setPhaseBNotice(true);
      } else {
        setErrorMessage((err as Error).message);
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="bg-graphite-900 border border-graphite-750 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-graphite-750">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-accent-lime" />
          <h3 className="text-sm font-semibold text-offwhite">Compose Mission</h3>
        </div>
        <span className="text-[11px] font-mono text-offwhite-subtle">
          Planning Workflow v0.1
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div>
          <label
            htmlFor="mission-title"
            className="block text-xs font-mono text-offwhite-muted mb-1"
          >
            Mission Title (Optional)
          </label>
          <input
            id="mission-title"
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="e.g. Architect Stripe Checkout & Webhook Integration"
            className="w-full px-3 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-accent-lime/60 font-sans transition-colors"
          />
        </div>

        <div>
          <label
            htmlFor="mission-goal"
            className="block text-xs font-mono text-offwhite-muted mb-1"
          >
            Objective & Technical Requirements
          </label>
          <textarea
            id="mission-goal"
            rows={3}
            value={requestText}
            onChange={(e) => setRequestText(e.target.value)}
            placeholder="Describe what you want the AI engineering team to plan. Specify database constraints, auth models, or acceptance criteria..."
            required
            className="w-full px-3 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-accent-lime/60 font-sans resize-none transition-colors"
          />
        </div>

        {phaseBNotice && (
          <div className="p-3 rounded-lg bg-amber-950/30 border border-amber-800/40 text-xs text-amber-200">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-amber-300">Phase B Contract In Progress</p>
                <p className="text-[11px] text-amber-300/80 mt-0.5">
                  The backend has frozen OpenAPI endpoints for missions (<code>POST /runs</code>), but the worker queue is scheduled for Milestone 1 Phase B.
                </p>
                <button
                  type="button"
                  onClick={togglePreviewMode}
                  className="mt-2 px-2.5 py-1 rounded bg-amber-900/50 hover:bg-amber-850 text-amber-100 border border-amber-700/50 text-[11px] font-mono transition-colors"
                >
                  Enable Contract Fixture Preview
                </button>
              </div>
            </div>
          </div>
        )}

        {errorMessage && (
          <div className="p-2.5 rounded-lg bg-rose-950/30 border border-rose-800/40 text-xs text-rose-300">
            {errorMessage}
          </div>
        )}

        <div className="flex items-center justify-between pt-1">
          <span className="text-[11px] text-offwhite-faint font-mono">
            Manager outlines • PM drafts tasks
          </span>
          <button
            type="submit"
            disabled={isSubmitting || !requestText.trim()}
            className="px-4 py-2 rounded-lg bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 font-semibold text-xs flex items-center gap-1.5 transition-all disabled:opacity-50 disabled:cursor-not-allowed shadow-sm shadow-accent-lime/10"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{isSubmitting ? "Submitting..." : "Start Mission Planning"}</span>
          </button>
        </div>
      </form>
    </div>
  );
};

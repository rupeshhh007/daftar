import React, { useState } from "react";
import { ArrowRight, Paperclip, AlertCircle, Bot, Sparkles, FileCode2 } from "lucide-react";
import { api, ApiClientError } from "../api/client";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

const STARTER_PROMPTS = [
  {
    label: "Auth PKCE Flow",
    text: "Implement OAuth 2.0 Authorization Code flow with PKCE, session token rotation, and refresh cookie handling.",
  },
  {
    label: "OpenAPI Contracts",
    text: "Generate typed TypeScript contracts and client schemas from the OpenAPI v3 spec with schema validation.",
  },
  {
    label: "SSE Reconnect Engine",
    text: "Add Server-Sent Events client adapter with exponential backoff reconnect and last-event-id synchronization.",
  },
];

export const MissionComposer: React.FC = () => {
  const { currentProject, previewMode, enablePreviewMode } = useProjects();
  const { setSnapshot } = useOffice();

  const [prompt, setPrompt] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [phaseBNotice, setPhaseBNotice] = useState<boolean>(false);
  const [showAttachNotice, setShowAttachNotice] = useState<boolean>(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !currentProject) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setPhaseBNotice(false);

    try {
      if (previewMode) {
        // Fast sandbox feedback in preview mode
        const mockSnapshot = {
          ...FIXTURE_RUN_SNAPSHOT,
          run: {
            ...FIXTURE_RUN_SNAPSHOT.run,
            id: crypto.randomUUID(),
            title: prompt.slice(0, 48),
            request_text: prompt.trim(),
            state: "PLANNING" as const,
          },
        };
        setSnapshot(mockSnapshot);
        setPrompt("");
        return;
      }

      const idempotencyKey = crypto.randomUUID();
      const snapshot = await api.createRun(
        currentProject.id,
        {
          request_text: prompt.trim(),
          title: prompt.slice(0, 48),
        },
        idempotencyKey
      );

      setSnapshot(snapshot);
      setPrompt("");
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
    <div id="composer" className="border border-workspace-border bg-workspace-surface p-6 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="text-[10px] font-mono font-bold tracking-widest text-brand-accent uppercase">
              Mission Dispatcher
            </span>
            <span className="text-workspace-border">•</span>
            <span className="text-[11px] font-mono text-workspace-muted">
              Autonomous Planning Pipeline
            </span>
          </div>
          <h2 className="font-display font-black text-lg text-workspace-text tracking-tight">
            What should your AI engineering team build?
          </h2>
        </div>

        {/* Starter Prompt Chips */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <span className="text-[10px] font-mono text-workspace-muted mr-1 flex items-center gap-1">
            <Sparkles className="w-3 h-3 text-brand-accent" />
            Quick Starters:
          </span>
          {STARTER_PROMPTS.map((starter) => (
            <button
              key={starter.label}
              type="button"
              onClick={() => setPrompt(starter.text)}
              className="text-[11px] font-mono px-2 py-0.5 bg-workspace-bg border border-workspace-border hover:border-brand-accent hover:text-brand-accent text-workspace-muted transition-colors rounded"
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div className="relative border border-workspace-border bg-workspace-bg focus-within:border-brand-accent transition-colors">
          <textarea
            id="mission-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe your architectural goal, bug fix, or feature specification in detail..."
            required
            className="w-full p-4 bg-transparent text-workspace-text text-sm placeholder:text-workspace-muted focus:outline-none resize-none font-sans"
          />

          {/* Bottom Composer Controls */}
          <div className="p-3 border-t border-workspace-border/60 bg-workspace-card/30 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={() => setShowAttachNotice(!showAttachNotice)}
                className="px-2.5 py-1 text-xs font-mono text-workspace-muted hover:text-workspace-text border border-workspace-border hover:border-zinc-600 rounded flex items-center gap-1.5 transition-colors"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Attach Spec / Files</span>
              </button>

              <div className="px-2.5 py-1 text-xs font-mono text-workspace-text bg-workspace-bg border border-workspace-border rounded flex items-center gap-1.5">
                <Bot className="w-3.5 h-3.5 text-brand-accent" />
                <span>Model: Gemini 2.5 Pro (Planning)</span>
              </div>
            </div>

            <button
              type="submit"
              disabled={isSubmitting || !prompt.trim()}
              className="btn-neo bg-brand-accent text-brand-ink px-5 py-1.5 text-xs uppercase font-bold tracking-wider disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2"
            >
              <span>{isSubmitting ? "Planning Architecture..." : "Dispatch Mission"}</span>
              <ArrowRight className="w-3.5 h-3.5 stroke-[3]" />
            </button>
          </div>
        </div>

        {/* Attachment Context Notice */}
        {showAttachNotice && (
          <div className="p-3 border border-workspace-border bg-workspace-card/50 text-xs text-workspace-muted flex items-start gap-2.5 animate-in fade-in duration-100">
            <FileCode2 className="w-4 h-4 text-brand-accent shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-workspace-text">Specification Attachment Context</p>
              <p className="text-[11px] text-workspace-muted mt-0.5">
                Paste inline references or file paths into the prompt. Full repository context is indexed by Codex & Gemini during plan synthesis.
              </p>
            </div>
          </div>
        )}

        {/* Phase B Truth Notice */}
        {phaseBNotice && (
          <div className="p-4 border border-amber-800/60 bg-amber-950/20 text-xs text-amber-200 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-amber-300">Phase B Milestone Boundary</p>
                <p className="text-[11px] text-amber-200/90 mt-0.5 leading-relaxed">
                  The backend has frozen OpenAPI mission contracts (<code>POST /runs</code>), but live background worker execution returns 501. Enable the contract fixture mode to test planned task breakdowns and approval gates.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={enablePreviewMode}
              className="btn-neo bg-amber-400 text-black text-xs px-3 py-1 font-mono uppercase"
            >
              Preview with Sample Fixtures
            </button>
          </div>
        )}

        {errorMessage && (
          <div className="p-3.5 border border-red-800/60 bg-red-950/20 text-xs text-red-300 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </form>
    </div>
  );
};

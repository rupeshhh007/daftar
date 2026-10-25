import React, { useState, useRef } from "react";
import { Send, Paperclip, AlertCircle, X, FileText } from "lucide-react";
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

interface MissionComposerProps {
  onMissionCreated?: (runId: string) => void;
  theme?: "paper" | "dark";
}

export const MissionComposer: React.FC<MissionComposerProps> = ({
  onMissionCreated,
  theme = "paper",
}) => {
  const { currentProject, previewMode, enablePreviewMode } = useProjects();
  const { setSnapshot, setActiveRunId } = useOffice();

  const promptRef = useRef<HTMLTextAreaElement>(null);
  const [prompt, setPrompt] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [phaseBNotice, setPhaseBNotice] = useState<boolean>(false);

  // File attachments state
  const [attachedFiles, setAttachedFiles] = useState<string[]>([]);
  const [showAttachModal, setShowAttachModal] = useState<boolean>(false);
  const [newFilePath, setNewFilePath] = useState("");

  const handleAddFile = (e: React.FormEvent) => {
    e.preventDefault();
    if (newFilePath.trim() && !attachedFiles.includes(newFilePath.trim())) {
      setAttachedFiles([...attachedFiles, newFilePath.trim()]);
      setNewFilePath("");
    }
  };

  const handleRemoveFile = (pathToRemove: string) => {
    setAttachedFiles(attachedFiles.filter((p) => p !== pathToRemove));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!prompt.trim() || !currentProject) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    setPhaseBNotice(false);

    try {
      const requestText =
        attachedFiles.length > 0
          ? `${prompt.trim()}\n\nReferenced Context Files:\n${attachedFiles.map((f) => `- ${f}`).join("\n")}`
          : prompt.trim();

      if (previewMode) {
        const runId = crypto.randomUUID();
        const mockSnapshot = {
          ...FIXTURE_RUN_SNAPSHOT,
          run: {
            ...FIXTURE_RUN_SNAPSHOT.run,
            id: runId,
            title: prompt.slice(0, 48),
            request_text: requestText,
            state: "PLANNING" as const,
          },
        };
        setSnapshot(mockSnapshot);
        setActiveRunId(runId);
        if (typeof window !== "undefined") {
          localStorage.setItem(`daftar_active_run_${currentProject.id}`, runId);
        }
        setPrompt("");
        setAttachedFiles([]);
        onMissionCreated?.(runId);
        return;
      }

      const idempotencyKey = crypto.randomUUID();
      const snapshot = await api.createRun(
        currentProject.id,
        {
          request_text: requestText,
          title: prompt.slice(0, 48),
        },
        idempotencyKey,
      );

      setSnapshot(snapshot);
      setActiveRunId(snapshot.run.id);
      if (typeof window !== "undefined") {
        localStorage.setItem(
          `daftar_active_run_${currentProject.id}`,
          snapshot.run.id,
        );
      }
      setPrompt("");
      setAttachedFiles([]);
      onMissionCreated?.(snapshot.run.id);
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

  const isPaper = theme === "paper";

  return (
    <div
      className={
        isPaper
          ? "mission-composer border border-studio-line bg-white rounded-2xl p-5 space-y-3 font-sans shadow-xs"
          : "border border-studio-line bg-studio-paper rounded-xl p-5 space-y-3 font-sans"
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          className={`font-bold text-sm ${
            isPaper ? "font-serif text-lg text-studio-ink" : "text-studio-ink"
          }`}
        >
          New mission
        </h3>

        {/* Quick Starters */}
        <div className="flex items-center gap-1.5 flex-wrap">
          {STARTER_PROMPTS.map((starter) => (
            <button
              key={starter.label}
              type="button"
              onClick={() => {
                setPrompt(starter.text);
                promptRef.current?.focus();
              }}
              className={`text-[11px] font-mono px-2 py-0.5 transition-colors rounded ${
                isPaper
                  ? "bg-studio-paper border border-studio-line hover:border-studio-ink hover:text-studio-ink text-studio-muted"
                  : "bg-studio-paper border border-studio-line hover:border-studio-blue hover:text-studio-blue text-studio-muted"
              }`}
            >
              {starter.label}
            </button>
          ))}
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-3">
        <div
          className={`rounded-xl border transition-colors overflow-hidden ${
            isPaper
              ? "border-studio-line bg-studio-paper/40 focus-within:bg-white focus-within:border-studio-ink"
              : "border-studio-line bg-studio-paper focus-within:border-studio-blue/60"
          }`}
        >
          <textarea
            ref={promptRef}
            id="mission-prompt"
            rows={3}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe the task…"
            required
            className={`w-full p-3.5 bg-transparent text-xs focus:outline-none resize-none font-sans ${
              isPaper
                ? "text-studio-ink placeholder:text-studio-muted"
                : "text-studio-ink placeholder:text-studio-muted"
            }`}
          />

          {/* Attached Files Pill Strip */}
          {attachedFiles.length > 0 && (
            <div className="px-3 pb-2 flex flex-wrap gap-1.5">
              {attachedFiles.map((file) => (
                <span
                  key={file}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[11px] font-mono border ${
                    isPaper
                      ? "bg-studio-surface text-studio-ink border-studio-line"
                      : "bg-studio-paper text-studio-ink border-studio-line"
                  }`}
                >
                  <FileText className="w-3 h-3 text-studio-blue" />
                  <span className="truncate max-w-[200px]">{file}</span>
                  <button
                    type="button"
                    onClick={() => handleRemoveFile(file)}
                    className="hover:text-red-500 ml-0.5"
                  >
                    <X className="w-3 h-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Bottom Toolbar matching Reference 02/04 exact layout */}
          <div
            className={`px-3 py-2 border-t flex items-center justify-between ${
              isPaper
                ? "border-studio-line bg-white/90"
                : "border-studio-line bg-studio-paper"
            }`}
          >
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowAttachModal(true)}
                className={`px-2.5 py-1 text-xs font-mono rounded-lg flex items-center gap-1.5 transition-colors border ${
                  isPaper
                    ? "text-studio-muted hover:text-studio-ink bg-studio-paper border-studio-line"
                    : "text-studio-muted hover:text-studio-ink bg-studio-paper border-studio-line"
                }`}
                title="Add repo-relative path references to mission prompt"
              >
                <Paperclip className="w-3.5 h-3.5" />
                <span>Reference paths</span>
                {attachedFiles.length > 0 && (
                  <span className="w-4 h-4 rounded-full bg-studio-yellow text-studio-muted text-[10px] font-bold flex items-center justify-center ml-0.5">
                    {attachedFiles.length}
                  </span>
                )}
              </button>
            </div>

            {/* Lime Send Arrow Button */}
            <button
              type="submit"
              disabled={isSubmitting || !prompt.trim()}
              className="w-9 h-8 rounded-lg bg-studio-yellow hover:bg-studio-yellow text-studio-muted disabled:opacity-40 disabled:cursor-not-allowed flex items-center justify-center transition-all shadow-sm active:scale-95"
              title="Send Mission"
            >
              <Send className="w-4 h-4 fill-[#0c0e14]" />
            </button>
          </div>
        </div>

        {/* Real File Attachment Dialog Modal */}
        {showAttachModal && (
          <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-studio-paper border border-studio-line rounded-xl max-w-md w-full p-5 space-y-4 shadow-2xl">
              <div className="flex items-center justify-between pb-2 border-b border-studio-line">
                <div className="flex items-center gap-2">
                  <Paperclip className="w-4 h-4 text-studio-blue" />
                  <h4 className="font-bold text-sm text-studio-ink">
                    Reference Repository Paths
                  </h4>
                </div>
                <button
                  type="button"
                  onClick={() => setShowAttachModal(false)}
                  className="text-studio-muted hover:text-studio-ink"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <p className="text-xs text-studio-muted leading-relaxed">
                Specify workspace file paths or architectural specs to reference
                in this mission. Paths are appended as context references to the
                prompt. Autonomous AST ingestion arrives in Milestone 1B.2.
              </p>

              <form onSubmit={handleAddFile} className="flex gap-2">
                <input
                  type="text"
                  value={newFilePath}
                  onChange={(e) => setNewFilePath(e.target.value)}
                  placeholder="e.g. services/api/auth.py or docs/spec.md"
                  className="flex-1 bg-studio-paper border border-studio-line rounded-md px-3 py-1.5 text-xs text-studio-ink focus:outline-none focus:border-studio-blue"
                />
                <button
                  type="submit"
                  disabled={!newFilePath.trim()}
                  className="btn-neo bg-studio-yellow text-studio-muted text-xs px-3 py-1.5 font-bold uppercase rounded-md"
                >
                  Add
                </button>
              </form>

              {attachedFiles.length > 0 && (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {attachedFiles.map((f) => (
                    <div
                      key={f}
                      className="flex items-center justify-between p-2 bg-studio-paper border border-studio-line rounded text-xs font-mono text-studio-ink"
                    >
                      <span className="truncate">{f}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFile(f)}
                        className="text-red-700 hover:text-red-700"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex justify-end pt-2">
                <button
                  type="button"
                  onClick={() => setShowAttachModal(false)}
                  className="btn-neo bg-white text-studio-muted text-xs px-4 py-1.5 font-bold uppercase rounded-md"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Phase B Notice */}
        {phaseBNotice && (
          <div className="p-3 border border-amber-800/60 bg-amber-50/20 rounded text-xs text-amber-700 space-y-2">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold text-amber-700">
                  Phase B Milestone Boundary
                </p>
                <p className="text-[11px] text-amber-700/90 mt-0.5 leading-relaxed">
                  Mission queues and event streaming are persisted via
                  PostgreSQL (Milestone 1B.1). Autonomous background agent
                  execution workers connect in Milestone 1B.2.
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
          <div className="p-3 border border-red-800/60 bg-red-50/20 rounded text-xs text-red-700 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0" />
            <span>{errorMessage}</span>
          </div>
        )}
      </form>
    </div>
  );
};

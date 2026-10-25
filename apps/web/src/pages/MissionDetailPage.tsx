import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  AlertCircle,
  FileCode,
  Clock,
  Sparkles,
  RefreshCw,
  FolderGit2,
} from "lucide-react";
import { api, ApiClientError } from "../api/client";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { PlannedTaskList } from "../components/PlannedTaskList";
import { PlanSummary } from "../components/PlanSummary";
import { StatusBadge } from "../components/StatusBadge";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

export const MissionDetailPage: React.FC = () => {
  const { projectId, runId } = useParams<{ projectId: string; runId: string }>();
  const { currentProject, previewMode, enablePreviewMode, isBackendAvailable } = useProjects();
  const { runSnapshot, setSnapshot, setActiveRunId } = useOffice();

  const [loading, setLoading] = useState(false);
  const [errorType, setErrorType] = useState<"501" | "offline" | "not_found" | "generic" | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"plan" | "tasks" | "activity">("plan");

  const fetchMission = React.useCallback(() => {
    if (previewMode) {
      setSnapshot(FIXTURE_RUN_SNAPSHOT);
      return;
    }

    if (runId) {
      setLoading(true);
      setErrorType(null);
      setErrorMessage(null);
      setActiveRunId(runId);

      api
        .getRun(runId)
        .then((snapshot) => {
          setSnapshot(snapshot);
        })
        .catch((err) => {
          if (err instanceof ApiClientError && err.isPhaseBNotImplemented) {
            setErrorType("501");
            setErrorMessage(
              "Backend mission retrieval endpoint (GET /runs/:id) returns 501 Not Implemented. Background agent execution is scheduled for Milestone 2."
            );
          } else if (!isBackendAvailable || err.message?.includes("fetch")) {
            setErrorType("offline");
            setErrorMessage(
              "Local backend is offline or unreachable on http://localhost:8000. Start the backend server or explore with sample fixtures."
            );
          } else {
            setErrorType("generic");
            setErrorMessage((err as Error).message);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [runId, previewMode, isBackendAvailable, setSnapshot, setActiveRunId]);

  useEffect(() => {
    fetchMission();
  }, [fetchMission]);

  const activeSnapshot = previewMode ? FIXTURE_RUN_SNAPSHOT : runSnapshot;
  const currentPlan = activeSnapshot?.current_plan;
  const isAwaitingApproval = activeSnapshot?.run.state === "AWAITING_APPROVAL";

  return (
    <div className="mission-workspace p-6 md:p-8 max-w-6xl mx-auto w-full h-full overflow-y-auto space-y-6 font-sans">
      {/* Top Header with Breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-workspace-border">
        <div className="flex items-center gap-3">
          <Link
            to={
              previewMode
                ? `/app/projects/${projectId || currentProject?.id || "default"}?preview=true`
                : `/app/projects/${projectId || currentProject?.id || "default"}`
            }
            className="p-2 border border-workspace-border bg-workspace-surface hover:bg-workspace-card text-workspace-text transition-colors"
            title="Return to Dashboard"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-mono text-workspace-muted">
                Mission / #{runId ? runId.slice(0, 8) : "Unassigned"}
              </span>
              {activeSnapshot && (
                <StatusBadge status={activeSnapshot.run.state} type="run" size="sm" />
              )}
            </div>
            <h1 className="font-sans text-2xl font-bold text-studio-ink tracking-tight mt-0.5">
              {activeSnapshot?.run.title || (loading ? "Loading mission..." : runId ? `Mission #${runId.slice(0, 8)}` : "Mission Overview")}
            </h1>
          </div>
        </div>

        <Link
          to={
            previewMode
              ? `/app/projects/${projectId || currentProject?.id || "default"}/office?preview=true`
              : `/app/projects/${projectId || currentProject?.id || "default"}/office`
          }
          className="px-3.5 py-1.5 rounded bg-workspace-surface hover:bg-workspace-card text-workspace-text text-xs font-semibold border border-workspace-border flex items-center gap-2 transition-colors"
        >
          <Building2 className="w-3.5 h-3.5 text-brand-accent" />
          <span>View in Living Office</span>
        </Link>
      </div>

      {/* Sub-tabs */}
      <div className="flex items-center gap-6 border-b border-workspace-border text-xs font-mono">
        <button
          type="button"
          onClick={() => setActiveTab("plan")}
          className={`pb-2.5 font-bold transition-colors ${
            activeTab === "plan"
              ? "text-brand-accent border-b-2 border-brand-accent"
              : "text-workspace-muted hover:text-workspace-text"
          }`}
        >
          Architectural Plan
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("tasks")}
          className={`pb-2.5 font-bold transition-colors ${
            activeTab === "tasks"
              ? "text-brand-accent border-b-2 border-brand-accent"
              : "text-workspace-muted hover:text-workspace-text"
          }`}
        >
          Task Decomposition
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("activity")}
          className={`pb-2.5 font-bold transition-colors ${
            activeTab === "activity"
              ? "text-brand-accent border-b-2 border-brand-accent"
              : "text-workspace-muted hover:text-workspace-text"
          }`}
        >
          Audit Activity Stream
        </button>
      </div>

      {loading && (
        <div className="p-4 border border-workspace-border bg-workspace-surface text-xs font-mono text-workspace-muted">
          Fetching mission snapshot from backend...
        </div>
      )}

      {/* Truthful Backend Notice / Error State Banner */}
      {errorType && !previewMode && (
        <div className="p-5 border border-amber-800/60 bg-amber-50/20 text-xs text-amber-700 space-y-3">
          <div className="flex items-start gap-3">
            <AlertCircle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-bold text-amber-700">
                {errorType === "501"
                  ? "Milestone 1 Contract Boundary (501 Not Implemented)"
                  : errorType === "offline"
                  ? "Backend Server Offline (:8000)"
                  : "Mission State Notice"}
              </p>
              <p className="text-[11px] text-amber-700/90 leading-relaxed max-w-2xl">
                {errorMessage}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={enablePreviewMode}
              className="btn-neo bg-amber-400 text-black text-xs px-3.5 py-1.5 font-mono uppercase font-bold flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>Explore With Sample Fixture</span>
            </button>

            <button
              type="button"
              onClick={fetchMission}
              className="px-3 py-1.5 border border-amber-800 text-amber-700 hover:text-studio-ink rounded text-xs font-mono flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry Connection</span>
            </button>

            <Link
              to={
                previewMode
                  ? `/app/projects/${projectId || currentProject?.id || "default"}?preview=true`
                  : `/app/projects/${projectId || currentProject?.id || "default"}`
              }
              className="px-3 py-1.5 border border-amber-800 text-amber-700 hover:text-studio-ink rounded text-xs font-mono flex items-center gap-1.5"
            >
              <FolderGit2 className="w-3.5 h-3.5" />
              <span>Return to Dashboard</span>
            </Link>
          </div>
        </div>
      )}

      {/* Human Approval Gate */}
      {isAwaitingApproval && activeSnapshot && (
        <ApprovalPanel
          approvalId={activeSnapshot.pending_approval?.id}
          expectedVersion={currentPlan?.version || 1}
        />
      )}

      {/* Main Grid: Plan Stepper & Current Task Inspection */}
      {activeSnapshot ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-6">
            {currentPlan ? (
              <>
                <PlanSummary plan={currentPlan} />
                <PlannedTaskList tasks={currentPlan.tasks} />
              </>
            ) : (
              <div className="p-8 border border-dashed border-workspace-border text-center text-xs text-workspace-muted font-mono">
                No execution plan proposed yet. The Manager and PM are reviewing the requirements.
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Current Task Details: Truthful rendering depending on previewMode vs live run */}
            {previewMode ? (
              <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-workspace-border">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-amber-700">
                    Sample Task (Fixture Preview)
                  </span>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-50 text-amber-700 border border-amber-800">
                    Preview Spec
                  </span>
                </div>

                <h3 className="font-sans font-bold text-base text-workspace-text">
                  Implement OAuth 2.0 PKCE token rotation
                </h3>

                <div className="space-y-2 text-xs font-mono">
                  <div className="flex items-center justify-between p-2.5 bg-workspace-bg border border-workspace-border">
                    <span className="flex items-center gap-2 text-workspace-text">
                      <FileCode className="w-3.5 h-3.5 text-blue-700" />
                      <span>services/api/auth/oauth.py</span>
                    </span>
                    <span className="text-emerald-700">Sample Diff</span>
                  </div>
                  <div className="flex items-center justify-between p-2.5 bg-workspace-bg border border-workspace-border">
                    <span className="flex items-center gap-2 text-workspace-text">
                      <FileCode className="w-3.5 h-3.5 text-blue-700" />
                      <span>apps/web/src/api/authClient.ts</span>
                    </span>
                    <span className="text-emerald-700">Sample Diff</span>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-workspace-border/60">
                  <div className="flex items-center gap-2.5 text-xs font-mono text-workspace-text">
                    <div className="w-7 h-9 bg-workspace-bg border border-workspace-border flex items-center justify-center p-0.5">
                      <AgentPixelAvatar role="ENGINEER" variant="face" size={20} />
                    </div>
                    <div>
                      <div className="font-bold">Engineer Persona</div>
                      <div className="text-[10px] text-workspace-muted">Sample Station</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-mono text-amber-700 font-bold">
                    Fixture Data
                  </span>
                </div>
              </div>
            ) : (
              /* Truthful live run inspection without invented diffs */
              <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-workspace-border">
                  <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted">
                    Live Mission Execution State
                  </span>
                  <StatusBadge status={activeSnapshot.run.state} type="run" size="sm" />
                </div>

                <div>
                  <h3 className="font-sans font-bold text-base text-workspace-text">
                    {activeSnapshot.run.title || "Active Mission"}
                  </h3>
                  <p className="text-xs text-workspace-muted mt-1">
                    {activeSnapshot.run.state === "QUEUED"
                      ? "Mission is queued in PostgreSQL job infrastructure awaiting lease fencing."
                      : activeSnapshot.run.state === "PLANNING"
                      ? "AI Manager and Product Manager are formulating architectural decomposition."
                      : activeSnapshot.run.state === "AWAITING_APPROVAL"
                      ? "Plan proposed. Awaiting explicit human authorization before execution."
                      : activeSnapshot.run.state === "PLAN_APPROVED"
                      ? "Plan approved by operator. Background code execution ready."
                      : `Mission run state: ${activeSnapshot.run.state}`}
                  </p>
                </div>

                {currentPlan?.tasks && currentPlan.tasks.length > 0 ? (
                  <div className="space-y-2 text-xs font-mono">
                    <div className="text-[10px] text-workspace-muted uppercase font-bold">
                      Planned Tasks ({currentPlan.tasks.length})
                    </div>
                    {currentPlan.tasks.slice(0, 3).map((task) => (
                      <div
                        key={task.id}
                        className="flex items-center justify-between p-2.5 bg-workspace-bg border border-workspace-border"
                      >
                        <span className="truncate text-workspace-text">{task.title}</span>
                        <StatusBadge status={task.assignee_role} type="role" size="sm" />
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 bg-workspace-bg border border-workspace-border text-[11px] font-mono text-workspace-muted">
                    No task diffs recorded yet. Tasks will appear once execution begins.
                  </div>
                )}
              </div>
            )}

            <LiveActivityTimeline />
          </div>
        </div>
      ) : (
        !errorType && (
          <div className="p-8 border border-workspace-border bg-workspace-surface text-center space-y-3">
            <Clock className="w-8 h-8 text-workspace-muted/40 mx-auto" />
            <p className="text-xs font-bold text-workspace-text">No active mission snapshot loaded</p>
            <p className="text-xs text-workspace-muted max-w-sm mx-auto">
              Return to the dashboard to submit an engineering mission or select a project.
            </p>
          </div>
        )
      )}
    </div>
  );
};

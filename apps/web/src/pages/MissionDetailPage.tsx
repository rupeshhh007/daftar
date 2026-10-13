import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Building2, AlertCircle, FileCode, Clock, Bot } from "lucide-react";
import { api, ApiClientError } from "../api/client";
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
  const { currentProject, previewMode, enablePreviewMode } = useProjects();
  const { runSnapshot, setSnapshot, setActiveRunId } = useOffice();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"plan" | "tasks" | "activity" | "files" | "approvals">("plan");

  useEffect(() => {
    if (previewMode) {
      setSnapshot(FIXTURE_RUN_SNAPSHOT);
      return;
    }

    if (runId) {
      setLoading(true);
      setError(null);
      setActiveRunId(runId);

      api
        .getRun(runId)
        .then((snapshot) => {
          setSnapshot(snapshot);
        })
        .catch((err) => {
          if (err instanceof ApiClientError && err.isPhaseBNotImplemented) {
            setError(
              "Backend mission retrieval endpoint (GET /runs/:id) is scheduled for Phase B. The worker has not yet queued this mission."
            );
          } else {
            setError((err as Error).message);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [runId, previewMode, setSnapshot, setActiveRunId]);

  const activeSnapshot = previewMode ? FIXTURE_RUN_SNAPSHOT : runSnapshot;
  const currentPlan = activeSnapshot?.current_plan;
  const isAwaitingApproval = activeSnapshot?.run.state === "AWAITING_APPROVAL";

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto w-full space-y-6 font-sans">
      {/* Top Header with Breadcrumbs */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-workspace-border">
        <div className="flex items-center gap-3">
          <Link
            to={`/app/projects/${projectId || currentProject?.id}`}
            className="p-2 border border-workspace-border bg-workspace-surface hover:bg-workspace-card text-workspace-text transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2.5">
              <span className="text-xs font-mono text-workspace-muted">
                Missions / #{runId ? runId.slice(0, 6) : "1001"}
              </span>
              {activeSnapshot && (
                <StatusBadge status={activeSnapshot.run.state} type="run" size="sm" />
              )}
            </div>
            <h1 className="font-display text-2xl font-black text-workspace-text tracking-tight mt-0.5">
              {activeSnapshot?.run.title || "Build user authentication system"}
            </h1>
          </div>
        </div>

        <Link
          to={`/app/projects/${projectId || currentProject?.id}/office`}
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
          Execution Plan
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
          Tasks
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
          Activity Stream
        </button>
      </div>

      {loading && (
        <div className="p-4 border border-workspace-border bg-workspace-surface text-xs font-mono text-workspace-muted">
          Fetching mission snapshot from backend...
        </div>
      )}

      {error && !previewMode && (
        <div className="p-4 border border-amber-800/60 bg-amber-950/20 text-xs text-amber-200 space-y-3">
          <div className="flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-amber-300">Phase B Contract Status</p>
              <p className="text-[11px] text-amber-200/90 mt-0.5 leading-relaxed">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={enablePreviewMode}
            className="btn-neo bg-amber-400 text-black text-xs px-3 py-1 font-mono uppercase"
          >
            Preview Contract Fixture Details
          </button>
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
              <div className="p-8 border border-dashed border-workspace-border text-center text-xs text-workspace-muted">
                No execution plan proposed yet. The Manager and PM are reviewing the requirements.
              </div>
            )}
          </div>

          <div className="lg:col-span-5 space-y-6">
            {/* Current Task Details Card */}
            <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted">
                Current Task
              </span>
              <h3 className="font-display font-bold text-base text-workspace-text">
                Implement authentication endpoints
              </h3>

              <div className="space-y-2 text-xs font-mono">
                <div className="flex items-center justify-between p-2 rounded bg-workspace-bg border border-workspace-border">
                  <span className="flex items-center gap-2 text-workspace-text">
                    <FileCode className="w-3.5 h-3.5 text-blue-400" />
                    <span>auth.py</span>
                  </span>
                  <span className="text-emerald-400">+142 -12</span>
                </div>

                <div className="flex items-center justify-between p-2 rounded bg-workspace-bg border border-workspace-border">
                  <span className="flex items-center gap-2 text-workspace-text">
                    <FileCode className="w-3.5 h-3.5 text-blue-400" />
                    <span>models.py</span>
                  </span>
                  <span className="text-emerald-400">+45 -3</span>
                </div>

                <div className="flex items-center justify-between p-2 rounded bg-workspace-bg border border-workspace-border">
                  <span className="flex items-center gap-2 text-workspace-text">
                    <FileCode className="w-3.5 h-3.5 text-blue-400" />
                    <span>routes.py</span>
                  </span>
                  <span className="text-emerald-400">+87 -6</span>
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs font-mono text-workspace-muted">
                  <Bot className="w-4 h-4 text-brand-accent" />
                  <span>Engineer (Milestone 2)</span>
                </div>
                <span className="text-[11px] font-mono text-workspace-muted">In review</span>
              </div>
            </div>

            <LiveActivityTimeline />
          </div>
        </div>
      ) : (
        !error && (
          <div className="p-8 border border-workspace-border bg-workspace-surface text-center space-y-3">
            <Clock className="w-8 h-8 text-workspace-muted mx-auto" />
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

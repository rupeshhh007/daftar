import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import { ArrowLeft, Building2, AlertCircle } from "lucide-react";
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
  const { currentProject, previewMode } = useProjects();
  const { runSnapshot, setSnapshot } = useOffice();

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (previewMode) {
      setSnapshot(FIXTURE_RUN_SNAPSHOT);
      return;
    }

    if (runId) {
      setLoading(true);
      api
        .getRun(runId)
        .then((snapshot) => {
          setSnapshot(snapshot);
        })
        .catch((err) => {
          if (err instanceof ApiClientError && err.isPhaseBNotImplemented) {
            setError(
              "Notice: The backend mission snapshot endpoint (GET /runs/:id) is scheduled for Phase B. Displaying contract fixtures for component review."
            );
            setSnapshot(FIXTURE_RUN_SNAPSHOT);
          } else {
            setError((err as Error).message);
          }
        })
        .finally(() => setLoading(false));
    }
  }, [runId, previewMode, setSnapshot]);

  const activeSnapshot = runSnapshot || FIXTURE_RUN_SNAPSHOT;
  const currentPlan = activeSnapshot.current_plan;
  const isAwaitingApproval = activeSnapshot.run.state === "AWAITING_APPROVAL";

  return (
    <div className="p-8 max-w-6xl mx-auto space-y-6 font-sans">
      <div className="flex items-center justify-between pb-4 border-b border-graphite-800">
        <div className="flex items-center gap-3">
          <Link
            to={`/app/projects/${projectId || currentProject?.id}`}
            className="p-1.5 rounded-lg bg-graphite-900 hover:bg-graphite-850 border border-graphite-750 text-offwhite-dim hover:text-offwhite transition-colors"
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-xl font-bold text-offwhite tracking-tight">
                {activeSnapshot.run.title || "Mission Details"}
              </h1>
              <StatusBadge status={activeSnapshot.run.state} type="run" />
            </div>
            <p className="text-xs font-mono text-offwhite-subtle mt-0.5">
              Run ID: {activeSnapshot.run.id} • Next Seq: {activeSnapshot.run.next_seq}
            </p>
          </div>
        </div>

        <Link
          to={`/app/projects/${projectId || currentProject?.id}/office`}
          className="px-3.5 py-1.5 rounded-lg bg-graphite-900 hover:bg-graphite-850 text-offwhite text-xs font-medium border border-graphite-750 flex items-center gap-1.5 transition-colors"
        >
          <Building2 className="w-3.5 h-3.5 text-accent-lime" />
          <span>View Living Office</span>
        </Link>
      </div>

      {loading && (
        <div className="p-3 rounded-xl bg-graphite-900 border border-graphite-800 text-xs font-mono text-offwhite-subtle">
          Refreshing mission snapshot from backend...
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-purple-950/30 border border-purple-800/40 text-xs text-purple-200 flex items-start gap-2">
          <AlertCircle className="w-4 h-4 text-purple-400 shrink-0 mt-0.5" />
          <p>{error}</p>
        </div>
      )}

      {/* Goal Description */}
      <div className="p-4 rounded-xl bg-graphite-900 border border-graphite-750 space-y-1">
        <span className="text-[10px] font-mono uppercase tracking-wider text-offwhite-subtle">
          Mission Objective
        </span>
        <p className="text-xs text-offwhite-dim font-sans leading-relaxed">
          {activeSnapshot.run.request_text}
        </p>
      </div>

      {isAwaitingApproval && (
        <ApprovalPanel
          approvalId={activeSnapshot.pending_approval?.id}
          expectedVersion={currentPlan?.version || 1}
        />
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-8 space-y-6">
          {currentPlan ? (
            <>
              <PlanSummary plan={currentPlan} />
              <PlannedTaskList tasks={currentPlan.tasks} />
            </>
          ) : (
            <div className="p-8 rounded-xl bg-graphite-900 border border-graphite-750 text-center text-xs text-offwhite-subtle">
              No plan proposed yet. The Manager and PM are outlining the architecture.
            </div>
          )}
        </div>

        <div className="lg:col-span-4">
          <LiveActivityTimeline />
        </div>
      </div>
    </div>
  );
};

import React, { useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import { Building2, ExternalLink } from "lucide-react";
import { AgentDetailsPanel } from "../components/AgentDetailsPanel";
import { AgentRoster } from "../components/AgentRoster";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { MissionComposer } from "../components/MissionComposer";
import { PlannedTaskList } from "../components/PlannedTaskList";
import { PlanSummary } from "../components/PlanSummary";
import { ProjectSwitcher } from "../components/ProjectSwitcher";
import { StatusBadge } from "../components/StatusBadge";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";

export const ProjectDashboardPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const { currentProject, selectProject, isLoading } = useProjects();
  const { runSnapshot, isApprovalPending, selectedAgent } = useOffice();

  useEffect(() => {
    if (projectId && currentProject?.id !== projectId) {
      selectProject(projectId);
    }
  }, [projectId, currentProject, selectProject]);

  const openOfficeInNewWindow = () => {
    const id = projectId || currentProject?.id || "default";
    const url = `/app/projects/${id}/office?window=true`;
    const popup = window.open(
      url,
      `daftar_office_${id}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank");
    }
  };

  if (!currentProject && isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-offwhite-subtle font-mono text-xs">
        Loading project state...
      </div>
    );
  }

  const currentPlan = runSnapshot?.current_plan;

  return (
    <div className="p-8 max-w-7xl mx-auto w-full space-y-6 font-sans">
      {/* Dashboard Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-graphite-800">
        <div>
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-offwhite tracking-tight">
              {currentProject?.name || "Project Dashboard"}
            </h1>
            <ProjectSwitcher />
          </div>
          <p className="text-xs text-offwhite-muted mt-1.5 max-w-2xl">
            {currentProject?.description || "Real-time AI engineering orchestration workspace."}
          </p>
        </div>

        <div className="flex items-center gap-2.5">
          <Link
            to={`/app/projects/${projectId || currentProject?.id}/office`}
            className="px-3.5 py-2 rounded-lg bg-graphite-900 hover:bg-graphite-850 text-offwhite text-xs font-medium border border-graphite-750 flex items-center gap-1.5 transition-colors"
          >
            <Building2 className="w-3.5 h-3.5 text-accent-lime" />
            <span>Living Office</span>
          </Link>

          <button
            type="button"
            onClick={openOfficeInNewWindow}
            className="px-3.5 py-2 rounded-lg bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 font-semibold text-xs flex items-center gap-1.5 transition-all shadow-sm shadow-accent-lime/10"
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Open in New Window</span>
          </button>
        </div>
      </div>

      {/* Current Active Mission Banner if Present */}
      {runSnapshot && (
        <div className="p-4 rounded-xl bg-graphite-900 border border-graphite-750 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="w-2.5 h-2.5 rounded-full bg-accent-lime animate-ping" />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-offwhite">
                  Active Mission: {runSnapshot.run.title || "Engineering Mission"}
                </span>
                <StatusBadge status={runSnapshot.run.state} type="run" size="sm" />
              </div>
              <p className="text-[11px] font-mono text-offwhite-muted mt-0.5">
                Run ID: {runSnapshot.run.id}
              </p>
            </div>
          </div>

          <Link
            to={`/app/projects/${projectId || currentProject?.id}/missions/${runSnapshot.run.id}`}
            className="text-xs font-mono text-accent-lime hover:underline"
          >
            View Mission Plan →
          </Link>
        </div>
      )}

      {/* Main Grid Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Mission Composer, Planned Tasks, Approval */}
        <div className="lg:col-span-7 space-y-6">
          <MissionComposer />

          {isApprovalPending && (
            <ApprovalPanel
              approvalId={runSnapshot?.pending_approval?.id}
              expectedVersion={currentPlan?.version || 1}
            />
          )}

          {currentPlan && (
            <>
              <PlanSummary plan={currentPlan} />
              <PlannedTaskList tasks={currentPlan.tasks} />
            </>
          )}
        </div>

        {/* Right Column: AI Agent Roster, Domain Activity Stream, Agent Inspector */}
        <div className="lg:col-span-5 space-y-6">
          {selectedAgent && <AgentDetailsPanel />}

          <AgentRoster />

          <LiveActivityTimeline />
        </div>
      </div>
    </div>
  );
};

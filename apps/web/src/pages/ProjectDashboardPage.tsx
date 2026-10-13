import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ExternalLink,
  CheckCircle2,
  Clock,
  TrendingUp,
} from "lucide-react";
import { AgentDetailsPanel } from "../components/AgentDetailsPanel";
import { AgentRoster } from "../components/AgentRoster";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { MissionComposer } from "../components/MissionComposer";
import { PlannedTaskList } from "../components/PlannedTaskList";
import { PlanSummary } from "../components/PlanSummary";
import { StatusBadge } from "../components/StatusBadge";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";

export const ProjectDashboardPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const { currentProject, selectProject, isLoading, previewMode } = useProjects();
  const { runSnapshot, isApprovalPending, selectedAgent } = useOffice();

  const [activeTab, setActiveTab] = useState<"overview" | "missions" | "files" | "activity" | "settings">("overview");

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
      <div className="flex-1 flex items-center justify-center p-12 text-workspace-muted font-mono text-xs">
        Loading workspace state...
      </div>
    );
  }

  // Truthful metrics based on real state
  const totalMissions = previewMode ? 12 : runSnapshot ? 1 : 0;
  const inProgressMissions = previewMode ? 3 : runSnapshot?.run.state === "PLANNING" ? 1 : 0;
  const completedMissions = previewMode ? 8 : 0;
  const awaitingReviewMissions = previewMode ? 1 : runSnapshot?.run.state === "AWAITING_APPROVAL" ? 1 : 0;

  const currentPlan = runSnapshot?.current_plan;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto w-full space-y-8 font-sans">
      {/* Project Header */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-black text-workspace-text tracking-tight">
              {currentProject?.name || "personal-os"}
            </h1>
            <p className="text-xs text-workspace-muted mt-1 max-w-xl">
              {currentProject?.description ||
                "A personal operating system for my ideas, tasks and knowledge."}
            </p>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-3 py-1.5 rounded bg-workspace-surface hover:bg-workspace-card text-workspace-text border border-workspace-border text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Office</span>
              <ExternalLink className="w-3.5 h-3.5 text-brand-accent ml-0.5" />
            </button>

            <a
              href="#composer"
              className="btn-neo bg-brand-accent text-brand-ink text-xs px-4 py-1.5 uppercase font-bold tracking-wider flex items-center gap-1.5"
            >
              <span>+ New Mission</span>
            </a>
          </div>
        </div>

        {/* Sub-navigation Tabs */}
        <div className="flex items-center gap-6 border-b border-workspace-border text-xs font-mono">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`pb-2.5 font-bold transition-colors ${
              activeTab === "overview"
                ? "text-brand-accent border-b-2 border-brand-accent"
                : "text-workspace-muted hover:text-workspace-text"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("missions")}
            className={`pb-2.5 font-bold transition-colors ${
              activeTab === "missions"
                ? "text-brand-accent border-b-2 border-brand-accent"
                : "text-workspace-muted hover:text-workspace-text"
            }`}
          >
            Missions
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
            Activity
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`pb-2.5 font-bold transition-colors ${
              activeTab === "settings"
                ? "text-brand-accent border-b-2 border-brand-accent"
                : "text-workspace-muted hover:text-workspace-text"
            }`}
          >
            Settings
          </button>
        </div>
      </div>

      {/* Metrics Strip */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="border border-workspace-border bg-workspace-surface p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-workspace-muted uppercase">Total Missions</div>
            <div className="font-display text-2xl font-black text-workspace-text mt-0.5">
              {totalMissions}
            </div>
          </div>
          <TrendingUp className="w-5 h-5 text-workspace-muted/60" />
        </div>

        <div className="border border-workspace-border bg-workspace-surface p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-workspace-muted uppercase">In Progress</div>
            <div className="font-display text-2xl font-black text-blue-400 mt-0.5">
              {inProgressMissions}
            </div>
          </div>
          <span className="w-2.5 h-2.5 rounded-full bg-blue-400 animate-pulse" />
        </div>

        <div className="border border-workspace-border bg-workspace-surface p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-workspace-muted uppercase">Completed</div>
            <div className="font-display text-2xl font-black text-emerald-400 mt-0.5">
              {completedMissions}
            </div>
          </div>
          <CheckCircle2 className="w-5 h-5 text-emerald-400/70" />
        </div>

        <div className="border border-workspace-border bg-workspace-surface p-4 flex items-center justify-between">
          <div>
            <div className="text-[11px] font-mono text-workspace-muted uppercase">Awaiting Review</div>
            <div className="font-display text-2xl font-black text-amber-400 mt-0.5">
              {awaitingReviewMissions}
            </div>
          </div>
          <Clock className="w-5 h-5 text-amber-400/70" />
        </div>
      </div>

      {/* Primary Canvas: Mission Composer */}
      <MissionComposer />

      {/* Human Approval Gate if Awaiting Decision */}
      {isApprovalPending && (
        <ApprovalPanel
          approvalId={runSnapshot?.pending_approval?.id}
          expectedVersion={currentPlan?.version || 1}
        />
      )}

      {/* Two Column Grid: Active Missions & Team/Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Active Missions & Execution Plans */}
        <div className="lg:col-span-7 space-y-6">
          <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-workspace-border">
              <h3 className="font-display font-bold text-sm text-workspace-text uppercase tracking-wide">
                Active Missions
              </h3>
              <span className="text-xs font-mono text-workspace-muted">
                {previewMode ? "Sample Workflow" : runSnapshot ? "1 Active Run" : "0 Active Runs"}
              </span>
            </div>

            {previewMode ? (
              <div className="space-y-2">
                <Link
                  to={`/app/projects/${currentProject?.id}/missions/run-auth-01`}
                  className="p-3 border border-workspace-border bg-workspace-card/50 hover:bg-workspace-hover flex items-center justify-between transition-colors group"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-brand-accent">#M-1042</span>
                      <span className="text-xs font-bold text-workspace-text group-hover:text-white">
                        Improve authentication flow
                      </span>
                    </div>
                    <div className="text-[11px] text-workspace-muted font-mono">
                      Assigned to Manager & Engineer
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800">
                    ● In Progress
                  </span>
                </Link>

                <Link
                  to={`/app/projects/${currentProject?.id}/missions/run-auth-01`}
                  className="p-3 border border-workspace-border bg-workspace-card/50 hover:bg-workspace-hover flex items-center justify-between transition-colors group"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-brand-accent">#M-1041</span>
                      <span className="text-xs font-bold text-workspace-text group-hover:text-white">
                        Add mobile responsive layout
                      </span>
                    </div>
                    <div className="text-[11px] text-workspace-muted font-mono">
                      Plan awaiting human sign-off
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-800">
                    ● Awaiting Review
                  </span>
                </Link>
              </div>
            ) : runSnapshot ? (
              <Link
                to={`/app/projects/${currentProject?.id}/missions/${runSnapshot.run.id}`}
                className="p-3.5 border border-workspace-border bg-workspace-card/50 hover:bg-workspace-hover flex items-center justify-between transition-colors group"
              >
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-brand-accent">
                      #{runSnapshot.run.id.slice(0, 6)}
                    </span>
                    <span className="text-xs font-bold text-workspace-text group-hover:text-white">
                      {runSnapshot.run.title || "Active Engineering Mission"}
                    </span>
                  </div>
                  <p className="text-[11px] text-workspace-muted mt-1 font-mono">
                    State: {runSnapshot.run.state}
                  </p>
                </div>
                <StatusBadge status={runSnapshot.run.state} type="run" size="sm" />
              </Link>
            ) : (
              <div className="p-8 text-center border border-dashed border-workspace-border space-y-2">
                <Clock className="w-8 h-8 text-workspace-muted/40 mx-auto" />
                <p className="text-xs font-bold text-workspace-muted">No active missions right now</p>
                <p className="text-[11px] text-workspace-muted max-w-sm mx-auto">
                  Use the composer above to submit a task to your AI team.
                </p>
              </div>
            )}
          </div>

          {/* Current Architectural Plan if active */}
          {currentPlan && (
            <div className="space-y-4">
              <PlanSummary plan={currentPlan} />
              <PlannedTaskList tasks={currentPlan.tasks} />
            </div>
          )}
        </div>

        {/* Right Column: AI Agent Roster & Live Activity Timeline */}
        <div className="lg:col-span-5 space-y-6">
          {selectedAgent && <AgentDetailsPanel />}

          <AgentRoster />

          <LiveActivityTimeline />
        </div>
      </div>
    </div>
  );
};

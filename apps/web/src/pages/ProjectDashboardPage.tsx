import React, { useEffect, useState } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ExternalLink,
  Compass,
  Workflow,
  Sparkles,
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
  const { currentProject, selectProject, isLoading, previewMode, enablePreviewMode } = useProjects();
  const { runSnapshot, isApprovalPending, selectedAgent } = useOffice();

  const [activeTab, setActiveTab] = useState<"overview" | "missions" | "activity" | "settings">("overview");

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

  const currentPlan = runSnapshot?.current_plan;

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto w-full space-y-8 font-sans">
      {/* Project Header */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 mb-1">
              <span className="text-[10px] font-mono uppercase tracking-widest text-brand-accent bg-workspace-card px-2 py-0.5 border border-workspace-border">
                Project Workspace
              </span>
              <span className="text-xs font-mono text-workspace-muted truncate max-w-[140px] sm:max-w-none">
                {currentProject?.id || "personal-os"}
              </span>
            </div>
            <h1 className="font-display text-3xl font-black text-workspace-text tracking-tight">
              {currentProject?.name || "personal-os"}
            </h1>
            <p className="text-xs text-workspace-muted mt-1 max-w-xl">
              {currentProject?.description ||
                "A personal operating system for autonomous multi-agent task execution and code generation."}
            </p>
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-3.5 py-1.5 rounded bg-workspace-surface hover:bg-workspace-card text-workspace-text border border-workspace-border text-xs font-semibold flex items-center gap-2 transition-colors group"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 group-hover:animate-ping" />
              <span>Daftar Live</span>
              <ExternalLink className="w-3.5 h-3.5 text-brand-accent ml-0.5" />
            </button>

            {previewMode ? (
              <span className="px-2.5 py-1 text-[11px] font-mono text-amber-300 bg-amber-950/40 border border-amber-800 rounded">
                Sample Preview Active
              </span>
            ) : (
              <button
                type="button"
                onClick={enablePreviewMode}
                className="px-3 py-1.5 text-xs font-mono text-workspace-muted hover:text-workspace-text bg-workspace-surface border border-workspace-border hover:border-zinc-600 rounded transition-colors"
              >
                Sample Preview
              </button>
            )}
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
            Audit Log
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

      {/* Primary Canvas: Mission Composer */}
      <MissionComposer />

      {/* Human Approval Gate if Awaiting Decision */}
      {isApprovalPending && (
        <ApprovalPanel
          approvalId={runSnapshot?.pending_approval?.id}
          expectedVersion={currentPlan?.version || 1}
        />
      )}

      {/* Two Column Grid: Active Missions / Quickstart & Team/Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column: Active Missions & Execution Plans OR Onboarding Guide */}
        <div className="lg:col-span-7 space-y-6">
          <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-workspace-border">
              <div className="flex items-center gap-2">
                <Workflow className="w-4 h-4 text-brand-accent" />
                <h3 className="font-display font-bold text-sm text-workspace-text uppercase tracking-wide">
                  Active Mission Queue
                </h3>
              </div>
              <span className="text-xs font-mono text-workspace-muted">
                {previewMode ? "2 Sample Runs" : runSnapshot ? "1 Active Run" : "0 Runs"}
              </span>
            </div>

            {previewMode ? (
              <div className="space-y-2.5">
                <Link
                  to={`/app/projects/${currentProject?.id}/missions/run-auth-01`}
                  className="p-3.5 border border-workspace-border bg-workspace-card/50 hover:bg-workspace-card flex items-center justify-between transition-colors group"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-brand-accent">#M-1042</span>
                      <span className="text-xs font-bold text-workspace-text group-hover:text-white">
                        Improve authentication flow & token rotation
                      </span>
                    </div>
                    <div className="text-[11px] text-workspace-muted font-mono">
                      Lead: Priya Sharma (Manager) • Engineer: Dev Patel
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-blue-950 text-blue-300 border border-blue-800">
                    ● In Planning
                  </span>
                </Link>

                <Link
                  to={`/app/projects/${currentProject?.id}/missions/run-auth-01`}
                  className="p-3.5 border border-workspace-border bg-workspace-card/50 hover:bg-workspace-card flex items-center justify-between transition-colors group"
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono font-bold text-brand-accent">#M-1041</span>
                      <span className="text-xs font-bold text-workspace-text group-hover:text-white">
                        Add mobile responsive layout with fluid breakpoints
                      </span>
                    </div>
                    <div className="text-[11px] text-workspace-muted font-mono">
                      Lead: Marcus Chen (PM) • Reviewer: Aisha Khan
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
                className="p-3.5 border border-workspace-border bg-workspace-card/50 hover:bg-workspace-card flex items-center justify-between transition-colors group"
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
              /* Truthful Developer Onboarding / First Mission Guide */
              <div className="p-6 border border-dashed border-workspace-border space-y-5">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Compass className="w-4 h-4 text-brand-accent" />
                    <span className="text-xs font-bold font-mono uppercase text-brand-accent">
                      Ready For Your First Mission
                    </span>
                  </div>
                  <p className="text-xs text-workspace-muted leading-relaxed">
                    Daftar orchestrates multi-agent engineering teams with human-in-the-loop guardrails. Follow this lifecycle to ship features:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div className="p-3 bg-workspace-bg border border-workspace-border space-y-1.5">
                    <div className="text-[10px] font-mono font-bold text-brand-accent">STEP 01</div>
                    <div className="text-xs font-bold text-workspace-text">Scope in Dispatcher</div>
                    <p className="text-[11px] text-workspace-muted leading-snug">
                      Enter requirements or click a quick starter above to initiate planning.
                    </p>
                  </div>

                  <div className="p-3 bg-workspace-bg border border-workspace-border space-y-1.5">
                    <div className="text-[10px] font-mono font-bold text-brand-accent">STEP 02</div>
                    <div className="text-xs font-bold text-workspace-text">Team Decomposition</div>
                    <p className="text-[11px] text-workspace-muted leading-snug">
                      Manager & PM draft tasks, acceptance criteria, and technical diffs.
                    </p>
                  </div>

                  <div className="p-3 bg-workspace-bg border border-workspace-border space-y-1.5">
                    <div className="text-[10px] font-mono font-bold text-brand-accent">STEP 03</div>
                    <div className="text-xs font-bold text-workspace-text">Human Sign-Off</div>
                    <p className="text-[11px] text-workspace-muted leading-snug">
                      Inspect architectural plans and approve before any code is modified.
                    </p>
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-between text-[11px] font-mono text-workspace-muted border-t border-workspace-border">
                  <span>Backend contracts: v1.0.0 (Strict OpenAPI)</span>
                  <button
                    type="button"
                    onClick={enablePreviewMode}
                    className="text-brand-accent hover:underline flex items-center gap-1"
                  >
                    <Sparkles className="w-3 h-3" />
                    Load Sample Preview
                  </button>
                </div>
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

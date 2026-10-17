import React, { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import {
  Plus,
  Loader2,
  CheckCircle2,
  CheckSquare,
  Activity,
  Settings,
  FolderGit2,
  ExternalLink,
  Shield,
  Code,
  FileCode,
  Search,
  FileText,
} from "lucide-react";
import { api } from "../api/client";
import { AgentDetailsPanel } from "../components/AgentDetailsPanel";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { AgentRoster } from "../components/AgentRoster";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { DashboardOfficeCompanion } from "../components/DashboardOfficeCompanion";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { MissionComposer } from "../components/MissionComposer";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import type { AgentRole, RunResponse } from "../types";

export const ProjectDashboardPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const { currentProject, selectProject, isLoading, previewMode, disablePreviewMode } = useProjects();
  const { runSnapshot, isApprovalPending, selectedAgentId } = useOffice();

  const [activeTab, setActiveTab] = useState<
    "overview" | "missions" | "agents" | "activity" | "files" | "settings"
  >("overview");

  const [missionsFilter, setMissionsFilter] = useState<"all" | "in_progress" | "review" | "approved">("all");

  const effectiveProjectId = projectId || currentProject?.id || "10000000-0000-4000-8000-000000000001";

  // Real missions from backend
  const [runs, setRuns] = useState<RunResponse[]>([]);
  const [isLoadingRuns, setIsLoadingRuns] = useState(false);

  const loadRuns = useCallback(async () => {
    if (previewMode) return;
    if (!effectiveProjectId) return;
    try {
      setIsLoadingRuns(true);
      const data = await api.listRuns(effectiveProjectId);
      setRuns(data.items || []);
    } catch (err) {
      console.warn("Failed to fetch project runs:", err);
      setRuns([]);
    } finally {
      setIsLoadingRuns(false);
    }
  }, [effectiveProjectId, previewMode]);

  useEffect(() => {
    if (projectId && currentProject?.id !== projectId) {
      selectProject(projectId);
    }
  }, [projectId, currentProject, selectProject]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  // Sync hash routing if user clicked sidebar links like #missions, #agents, #files, #activity
  useEffect(() => {
    const hash = window.location.hash.replace("#", "");
    if (["overview", "missions", "agents", "activity", "files", "settings"].includes(hash)) {
      setActiveTab(hash as any);
    }
  }, []);

  const openOfficeInNewWindow = () => {
    const url = `/app/projects/${effectiveProjectId}/office?window=true`;
    const popup = window.open(
      url,
      `daftar_office_${effectiveProjectId}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank");
    }
  };

  // Truthful metrics derivation
  // In Milestone 1, runs are planning runs; PLAN_APPROVED is Planning Approved, not completed code execution.
  const totalMissions = previewMode ? 12 : runs.length;
  const inProgressMissions = previewMode
    ? 3
    : runs.filter(
        (r) => r.state === "PLANNING" || r.state === "QUEUED"
      ).length;
  const completedMissions = previewMode
    ? 8
    : runs.filter((r) => r.state === "PLAN_APPROVED").length;
  const awaitingReviewMissions = previewMode
    ? 1
    : runs.filter((r) => r.state === "AWAITING_APPROVAL").length;

  const currentPlan = runSnapshot?.current_plan || (previewMode ? FIXTURE_RUN_SNAPSHOT.current_plan : null);
  const activeRun = previewMode ? FIXTURE_RUN_SNAPSHOT.run : (runSnapshot?.run || runs[0] || null);

  // Preview missions matching Reference 04 / Reference 02 exact rows
  const previewMissions = [
    {
      id: "M-1042",
      title: "Improve authentication flow",
      state: "In Progress",
      role: "ENGINEER" as AgentRole,
      time: "12m ago",
      badge: "border-[#111310] text-[#111310] bg-[#F5F1E8]",
      dot: "bg-[#111310]",
    },
    {
      id: "M-1041",
      title: "Add mobile responsive layout",
      state: "Awaiting Review",
      role: "PRODUCT_MANAGER" as AgentRole,
      time: "2h ago",
      badge: "border-amber-300 text-amber-900 bg-amber-50",
      dot: "bg-amber-600",
    },
    {
      id: "M-1040",
      title: "Fix onboarding edge cases",
      state: "In Progress",
      role: "ENGINEER" as AgentRole,
      time: "4h ago",
      badge: "border-[#111310] text-[#111310] bg-[#F5F1E8]",
      dot: "bg-[#111310]",
    },
    {
      id: "M-1038",
      title: "Design settings page",
      state: "Not Started",
      role: "REVIEWER" as AgentRole,
      time: "1d ago",
      badge: "border-[#DDD9CF] text-[#8C887E] bg-white",
      dot: "bg-[#8C887E]",
    },
    {
      id: "M-1037",
      title: "Add data export feature",
      state: "Completed",
      role: "ENGINEER" as AgentRole,
      time: "2d ago",
      badge: "border-emerald-300 text-emerald-800 bg-emerald-50",
      dot: "bg-[#2BB864]",
    },
  ];

  if (!currentProject && isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-[#8C887E] font-mono text-xs">
        Loading workspace state...
      </div>
    );
  }

  return (
    <div id="dashboard-scroll-canvas" className="flex-1 overflow-y-auto w-full bg-[#F5F1E8] text-[#111310] font-sans selection:bg-[#D2F832] selection:text-[#111310]">
      {/* Segregated Preview Fixture Banner */}
      {previewMode && (
        <div className="mx-6 sm:mx-8 mt-6 p-3 bg-amber-100 border border-amber-300 rounded-xl flex items-center justify-between text-xs text-amber-900 shadow-xs">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
            <span className="font-mono font-bold uppercase tracking-wider">
              Fixture Showcase Preview
            </span>
            <span className="text-amber-800/80 hidden sm:inline">
              — Displaying populated Reference 04 dashboard layout with interactive fixtures.
            </span>
          </div>
          <button
            type="button"
            onClick={disablePreviewMode}
            className="font-mono text-[11px] underline hover:text-black font-semibold"
          >
            Return to Live State
          </button>
        </div>
      )}

      {/* Top Header Breadcrumb / Search strip */}
      <header className="px-6 sm:px-8 py-3.5 border-b border-[#DDD9CF] flex flex-wrap items-center justify-between gap-3 bg-white/40">
        <div className="flex items-center gap-2 text-xs font-mono text-[#8C887E]">
          <Link to="/app" aria-label="Back to projects" className="hover:text-[#111310] transition-colors">Projects</Link>
          <span>/</span>
          <span className="text-[#111310] font-semibold">{currentProject?.name || "Personal Workspace"}</span>
        </div>

        <div className="flex items-center gap-3">
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#8C887E] absolute left-3 pointer-events-none" />
            <input
              type="text"
              placeholder="Search missions, agents... (⌘K)"
              className="pl-8 pr-4 py-1.5 bg-white/70 hover:bg-white focus:bg-white border border-[#DDD9CF] rounded-lg text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] transition-colors w-48 sm:w-64"
            />
          </div>

          <div className="px-3 py-1.5 rounded-lg bg-white border border-[#DDD9CF] text-xs font-mono text-[#111310] flex items-center gap-2 shadow-xs">
            <span>{currentProject?.name || "Personal Workspace"}</span>
          </div>
        </div>
      </header>

      {/* Masthead & Sub Navigation Tabs Bar matching Reference 04 */}
      <div className="px-6 sm:px-8 pt-6 pb-0 border-b border-[#DDD9CF] space-y-4 bg-[#F5F1E8]">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#111310] flex items-center">
              <span>{currentProject?.name ? `Daftar Studio · ${currentProject.name}` : "Daftar Studio"}</span>
              <span className="w-2.5 h-2.5 rounded-full bg-[#D2F832] inline-block ml-1.5 shadow-xs" />
            </h1>
            <p className="text-xs sm:text-sm text-[#6E6B63] max-w-2xl leading-relaxed">
              {currentProject?.description ||
                "From a thought to working software. An autonomous agent team for software design and engineering."}
            </p>
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-3.5 py-2 rounded-xl bg-white hover:bg-[#EAE5D9] text-[#111310] border border-[#DDD9CF] text-xs font-semibold flex items-center gap-2 transition-colors shadow-xs"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>Live Office</span>
              <ExternalLink className="w-3.5 h-3.5 text-[#8C887E]" />
            </button>

            <a
              href="#composer"
              className="px-4 py-2 rounded-xl bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] font-bold text-xs flex items-center gap-1.5 shadow-sm active:scale-95 transition-all"
            >
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New mission</span>
            </a>
          </div>
        </div>

        {/* Sub-navigation Tabs Strip */}
        <div className="flex items-center gap-6 sm:gap-8 text-sm overflow-x-auto border-t border-[#DDD9CF]/70 pt-3">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "overview"
                ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                : "text-[#8C887E] hover:text-[#111310]"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("missions")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "missions"
                ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                : "text-[#8C887E] hover:text-[#111310]"
            }`}
          >
            Missions {!previewMode && runs.length > 0 && `(${runs.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("agents")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "agents"
                ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                : "text-[#8C887E] hover:text-[#111310]"
            }`}
          >
            Agents
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("activity")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "activity"
                ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                : "text-[#8C887E] hover:text-[#111310]"
            }`}
          >
            Activity
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("files")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "files"
                ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                : "text-[#8C887E] hover:text-[#111310]"
            }`}
          >
            Files
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "settings"
                ? "text-[#111310] border-b-2 border-[#111310] font-bold"
                : "text-[#8C887E] hover:text-[#111310]"
            }`}
          >
            Settings
          </button>
        </div>
      </div>

      {/* Human Approval Gate if Awaiting Decision */}
      {isApprovalPending && (
        <div className="px-6 sm:px-8 pt-6">
          <ApprovalPanel
            approvalId={runSnapshot?.pending_approval?.id}
            expectedVersion={currentPlan?.version || 1}
          />
        </div>
      )}

      {/* Tab Content Display */}
      {activeTab === "overview" && (
        <div className="p-6 sm:p-8 space-y-6">
          {/* Editorial Metric Strip */}
          <div className="bg-white border border-[#DDD9CF] rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-[#DDD9CF] shadow-xs">
            {/* 1. Total Missions */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <span className="text-[11px] text-[#6E6B63] font-mono uppercase tracking-wider">
                Total Missions
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-[#111310] mt-1">
                {totalMissions}
              </div>
            </div>

            {/* 2. In Progress */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <span className="text-[11px] text-[#6E6B63] font-mono uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#111310]" />
                In Progress
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-[#111310] mt-1">
                {inProgressMissions}
              </div>
            </div>

            {/* 3. Completed (Plan Approved) */}
            <div
              className="p-4 sm:p-5 flex flex-col justify-between"
              title="Milestone 1 scopes plan approval; background execution continues in Milestone 2."
            >
              <span className="text-[11px] text-[#6E6B63] font-mono uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                Completed
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-[#111310] mt-1">
                {completedMissions}
              </div>
            </div>

            {/* 4. Awaiting Review */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <span className="text-[11px] text-[#6E6B63] font-mono uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                Awaiting Review
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-[#111310] mt-1">
                {awaitingReviewMissions}
              </div>
            </div>
          </div>

          {/* Two-Column Workspace Layout matching Reference 04 */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column (7 cols): MissionComposer, Active Missions, Recent Activity */}
            <div className="lg:col-span-7 space-y-6">
              {/* Mission Composer */}
              <div id="composer">
                <MissionComposer theme="paper" onMissionCreated={() => loadRuns()} />
              </div>

              {/* Active Missions Card */}
              <div className="border border-[#DDD9CF] bg-white rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-[#DDD9CF]">
                  <h3 className="font-serif text-lg font-bold text-[#111310]">Active Missions</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("missions")}
                    className="text-xs text-[#111310] hover:underline flex items-center gap-1 font-mono font-medium"
                  >
                    <span>View all</span>
                    <span>→</span>
                  </button>
                </div>

                {/* Preview Mode Showcase Missions */}
                {previewMode ? (
                  <div className="space-y-1.5">
                    {previewMissions.map((m) => (
                      <Link
                        key={m.id}
                        to={`/app/projects/${effectiveProjectId}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}${previewMode ? "?preview=true" : ""}`}
                        className="w-full p-3 rounded-xl hover:bg-[#F5F1E8] border border-transparent hover:border-[#DDD9CF] transition-colors flex items-center justify-between gap-3 text-left group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-mono text-[#8C887E] shrink-0">#{m.id}</span>
                          <span className="text-xs font-bold text-[#111310] group-hover:text-black truncate">
                            {m.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border ${m.badge}`}>
                            <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
                            <span>{m.state}</span>
                          </span>
                          <span className="text-[11px] font-mono text-[#8C887E] shrink-0">{m.time}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  /* Real Live Missions from PostgreSQL API */
                  <div className="space-y-1.5">
                    {isLoadingRuns ? (
                      <div className="py-6 text-center text-xs text-[#8C887E] flex items-center justify-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-[#111310]" />
                        <span>Fetching real mission records...</span>
                      </div>
                    ) : runs.length === 0 ? (
                      <div className="py-6 px-4 text-center border border-dashed border-[#DDD9CF] rounded-xl text-xs text-[#8C887E] font-mono">
                        No active missions. Submit a prompt above to start planning.
                      </div>
                    ) : (
                      runs.slice(0, 6).map((r) => {
                        const isAwaiting = r.state === "AWAITING_APPROVAL";
                        const isInProgress = r.state === "PLANNING" || r.state === "QUEUED";
                        const isDone = r.state === "PLAN_APPROVED";
                        const badgeStyle = isAwaiting
                          ? "border-amber-300 text-amber-900 bg-amber-50"
                          : isInProgress
                          ? "border-[#111310] text-[#111310] bg-[#F5F1E8]"
                          : isDone
                          ? "border-emerald-300 text-emerald-800 bg-emerald-50"
                          : "border-[#DDD9CF] text-[#6E6B63] bg-[#F5F1E8]";

                        const dotStyle = isAwaiting
                          ? "bg-amber-600"
                          : isInProgress
                          ? "bg-[#111310]"
                          : isDone
                          ? "bg-[#2BB864]"
                          : "bg-[#8C887E]";

                        return (
                          <Link
                            key={r.id}
                            to={`/app/projects/${effectiveProjectId}/missions/${r.id}${previewMode ? "?preview=true" : ""}`}
                            className="w-full p-3 rounded-xl hover:bg-[#F5F1E8] border border-transparent hover:border-[#DDD9CF] transition-colors flex items-center justify-between gap-3 text-left group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="text-xs font-mono text-[#8C887E] shrink-0">
                                #{r.id.slice(0, 8)}
                              </span>
                              <span className="text-xs font-bold text-[#111310] group-hover:text-black truncate">
                                {r.title || r.request_text.slice(0, 48)}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border ${badgeStyle}`}>
                                <span className={`w-1.5 h-1.5 rounded-full ${dotStyle}`} />
                                <span>{r.state.replace("_", " ")}</span>
                              </span>
                              <span className="text-[11px] font-mono text-[#8C887E] shrink-0">
                                {new Date(r.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                              </span>
                            </div>
                          </Link>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Recent Activity Card */}
              <div className="border border-[#DDD9CF] bg-white rounded-2xl p-5 space-y-3 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-[#DDD9CF]">
                  <h3 className="font-serif text-lg font-bold text-[#111310]">Recent Activity</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("activity")}
                    className="text-xs text-[#111310] hover:underline flex items-center gap-1 font-mono font-medium"
                  >
                    <span>View all</span>
                    <span>→</span>
                  </button>
                </div>

                <div className="space-y-3">
                  {[
                    {
                      role: "ENGINEER" as const,
                      text: "Engineer pushed new changes",
                      time: "2m ago",
                    },
                    {
                      role: "PRODUCT_MANAGER" as const,
                      text: "Product Manager updated requirements",
                      time: "8m ago",
                    },
                    {
                      role: "REVIEWER" as const,
                      text: "Reviewer added review comments",
                      time: "12m ago",
                    },
                    {
                      role: "MANAGER" as const,
                      text: "Manager updated mission plan",
                      time: "1h ago",
                    },
                  ].map((act, idx) => (
                    <div key={idx} className="flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-7 h-7 rounded-lg border border-[#DDD9CF] bg-[#F5F1E8] flex items-center justify-center shrink-0 overflow-hidden shadow-xs">
                          <AgentPixelAvatar role={act.role} variant="face" size={18} />
                        </div>
                        <span className="font-medium text-[#111310] truncate">{act.text}</span>
                      </div>
                      <span className="text-[11px] font-mono text-[#8C887E] shrink-0">{act.time}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Column (5 cols): Current Mission, Agent Team, Living Office Companion, Quote */}
            <div className="lg:col-span-5 space-y-6">
              {/* Current Mission Card matching Reference 04 Stepped Phase Timeline */}
              <div className="border border-[#DDD9CF] bg-white rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-[#DDD9CF]">
                  <h3 className="font-serif text-lg font-bold text-[#111310]">Current Mission</h3>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border border-[#111310] text-[#111310] bg-[#F5F1E8]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#111310]" />
                    <span>
                      {previewMode
                        ? "In Progress"
                        : activeRun
                        ? activeRun.state.replace("_", " ")
                        : "Standby"}
                    </span>
                  </span>
                </div>

                {previewMode ? (
                  <>
                    <div>
                      <h4 className="font-bold text-base text-[#111310]">
                        Improve authentication flow
                      </h4>
                      <p className="text-xs text-[#6E6B63] mt-1 leading-relaxed">
                        Simplify the login experience and add social authentication options.
                      </p>
                    </div>

                    {/* Editorial Phase Track */}
                    <div className="py-2 space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-[#DDD9CF]/60">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-[#111310]">1. Define Work</span>
                        </div>
                        <span className="text-[11px] text-[#8C887E]">12:14 PM</span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 px-2.5 rounded-lg bg-[#D2F832]/20 border border-[#D2F832]">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-[#111310] animate-ping shrink-0" />
                          <span className="font-bold text-[#111310]">2. Review Plan</span>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#111310] text-[#D2F832]">
                          Awaiting Approval
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-[#DDD9CF]/40 opacity-50">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-[#8C887E]">3</span>
                          <span className="text-[#6E6B63]">3. Build</span>
                        </div>
                        <span className="text-[11px] text-[#8C887E]">Pending</span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 opacity-40">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-[#8C887E]">4</span>
                          <span className="text-[#6E6B63]">4. Verify</span>
                        </div>
                        <span className="text-[11px] text-[#8C887E]">Pending</span>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center justify-between pt-2 border-t border-[#DDD9CF]">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/app/projects/${effectiveProjectId}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`}
                          className="px-3 py-1.5 rounded-lg bg-[#111310] hover:bg-black text-white font-bold text-xs flex items-center gap-1.5 shadow-xs"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#D2F832]" />
                          <span>View plan</span>
                        </Link>
                        <Link
                          to={`/app/projects/${effectiveProjectId}/build`}
                          className="px-3 py-1.5 rounded-lg bg-white border border-[#DDD9CF] hover:bg-[#EAE5D9] text-[#111310] font-medium text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                        >
                          <Code className="w-3.5 h-3.5 text-[#6E6B63]" />
                          <span>Build workbench</span>
                        </Link>
                      </div>
                    </div>
                  </>
                ) : activeRun ? (
                  <>
                    <div>
                      <h4 className="font-bold text-base text-[#111310]">
                        {activeRun.title || activeRun.request_text.slice(0, 48)}
                      </h4>
                      <p className="text-xs text-[#6E6B63] mt-1 leading-relaxed">
                        {activeRun.request_text}
                      </p>
                    </div>

                    {/* Editorial Phase Track */}
                    <div className="py-2 space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-[#DDD9CF]/60">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-[#111310]">1. Define Work</span>
                        </div>
                        <span className="text-[11px] text-[#8C887E]">
                          {new Date(activeRun.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>

                      <div className={`flex items-center justify-between text-xs font-mono py-1.5 px-2.5 rounded-lg ${
                        activeRun.state === "AWAITING_APPROVAL"
                          ? "bg-[#D2F832]/20 border border-[#D2F832]"
                          : "border-b border-[#DDD9CF]/60"
                      }`}>
                        <div className="flex items-center gap-2">
                          {activeRun.state === "PLAN_APPROVED" ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-[#111310] shrink-0" />
                          )}
                          <span className="font-bold text-[#111310]">2. Review Plan</span>
                        </div>
                        {activeRun.state === "AWAITING_APPROVAL" ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-[#111310] text-[#D2F832]">
                            Awaiting Approval
                          </span>
                        ) : (
                          <span className="text-[11px] text-[#8C887E]">
                            {activeRun.state.replace("_", " ")}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-[#DDD9CF]/40 opacity-50">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-[#8C887E]">3</span>
                          <span className="text-[#6E6B63]">3. Build</span>
                        </div>
                        <span className="text-[11px] text-[#8C887E]">Milestone 2</span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 opacity-40">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-[#8C887E]">4</span>
                          <span className="text-[#6E6B63]">4. Verify</span>
                        </div>
                        <span className="text-[11px] text-[#8C887E]">Pending</span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-[#DDD9CF]">
                      <Link
                        to={`/app/projects/${effectiveProjectId}/missions/${activeRun.id}`}
                        className="text-xs font-bold text-[#111310] hover:underline flex items-center gap-1 font-mono"
                      >
                        <span>Open Mission Console</span>
                        <span>→</span>
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[#8C887E] py-6 px-4 text-center border border-dashed border-[#DDD9CF] rounded-xl font-mono">
                    No active mission. Submit a prompt above to start planning.
                  </div>
                )}
              </div>

              {/* Agent Team Roster */}
              <AgentRoster theme="paper" />

              {/* Agent Inspector if an agent is selected */}
              {selectedAgentId && <AgentDetailsPanel />}

              {/* Dashboard Office Companion Widget */}
              <DashboardOfficeCompanion projectId={effectiveProjectId} theme="paper" />
            </div>
          </div>
        </div>
      )}

      {/* Tab: Missions */}
      {activeTab === "missions" && (
        <div className="p-6 sm:p-8">
          <div className="border border-[#DDD9CF] bg-white rounded-2xl p-6 space-y-4 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[#DDD9CF]">
              <div className="flex items-center gap-2">
                <CheckSquare className="w-4 h-4 text-[#111310]" />
                <h3 className="font-serif text-lg font-bold text-[#111310]">All Project Missions</h3>
              </div>

              {/* Filter Chips */}
              <div className="flex items-center gap-2 text-xs font-mono">
                {[
                  { id: "all", label: "All" },
                  { id: "in_progress", label: "In Progress" },
                  { id: "review", label: "Awaiting Review" },
                  { id: "approved", label: "Plan Approved" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => setMissionsFilter(f.id as any)}
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      missionsFilter === f.id
                        ? "bg-[#111310] text-white font-bold"
                        : "bg-[#F5F1E8] text-[#6E6B63] hover:text-[#111310] border border-[#DDD9CF]"
                    }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-2">
              {previewMode ? (
                previewMissions
                  .filter((m) => {
                    if (missionsFilter === "all") return true;
                    if (missionsFilter === "in_progress") return m.state === "In Progress";
                    if (missionsFilter === "review") return m.state === "Awaiting Review";
                    if (missionsFilter === "approved") return m.state === "Completed";
                    return true;
                  })
                  .map((m) => (
                    <Link
                      key={m.id}
                      to={`/app/projects/${effectiveProjectId}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}${previewMode ? "?preview=true" : ""}`}
                      className="p-3.5 bg-white hover:bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl flex items-center justify-between transition-colors group shadow-2xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-[#111310] font-bold">#{m.id}</span>
                          <span className="text-xs font-bold text-[#111310] group-hover:text-black">
                            {m.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#6E6B63] flex items-center gap-2">
                          <span>Role: {m.role}</span>
                          <span>•</span>
                          <span>{m.time}</span>
                        </div>
                      </div>
                      <span className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border ${m.badge}`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
                        <span>{m.state}</span>
                      </span>
                    </Link>
                  ))
              ) : runs.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#8C887E]">
                  No missions created yet for this project.
                </div>
              ) : (
                runs
                  .filter((r) => {
                    if (missionsFilter === "all") return true;
                    if (missionsFilter === "in_progress") return r.state === "PLANNING" || r.state === "QUEUED";
                    if (missionsFilter === "review") return r.state === "AWAITING_APPROVAL";
                    if (missionsFilter === "approved") return r.state === "PLAN_APPROVED";
                    return true;
                  })
                  .map((m) => (
                    <Link
                      key={m.id}
                      to={`/app/projects/${effectiveProjectId}/missions/${m.id}${previewMode ? "?preview=true" : ""}`}
                      className="p-3.5 bg-white hover:bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl flex items-center justify-between transition-colors group shadow-2xs"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-[#111310] font-bold">#{m.id.slice(0, 8)}</span>
                          <span className="text-xs font-bold text-[#111310] group-hover:text-black">
                            {m.title || m.request_text.slice(0, 48)}
                          </span>
                        </div>
                        <div className="text-[11px] text-[#6E6B63]">
                          Created: {new Date(m.created_at).toLocaleDateString()} {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#F5F1E8] text-[#111310] border border-[#DDD9CF]">
                        {m.state.replace("_", " ")}
                      </span>
                    </Link>
                  ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Tab: Agents */}
      {activeTab === "agents" && (
        <div className="p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <AgentRoster theme="paper" />
            <AgentDetailsPanel />
          </div>
        </div>
      )}

      {/* Tab: Activity */}
      {activeTab === "activity" && (
        <div className="p-6 sm:p-8">
          <div className="border border-[#DDD9CF] bg-white rounded-2xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#DDD9CF]">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-[#111310]" />
                <h3 className="font-serif text-lg font-bold text-[#111310]">Audit Trail & Event Log</h3>
              </div>
              <span className="text-xs font-mono text-[#8C887E]">SSE Live Bus</span>
            </div>

            <LiveActivityTimeline />
          </div>
        </div>
      )}

      {/* Tab: Files */}
      {activeTab === "files" && (
        <div className="p-6 sm:p-8">
          <div className="border border-[#DDD9CF] bg-white rounded-2xl p-6 space-y-4 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#DDD9CF]">
              <div className="flex items-center gap-2">
                <FolderGit2 className="w-4 h-4 text-[#111310]" />
                <h3 className="font-serif text-lg font-bold text-[#111310]">Project Context & Contracts</h3>
              </div>
              <span className="text-xs font-mono text-[#8C887E]">Milestone 1 Contracts</span>
            </div>

            <div className="divide-y divide-[#DDD9CF] border border-[#DDD9CF] rounded-xl overflow-hidden bg-white text-xs font-mono">
              <div className="px-4 py-3 flex items-center justify-between hover:bg-[#F5F1E8] transition-colors">
                <div className="flex items-center gap-2.5">
                  <FileCode className="w-4 h-4 text-[#111310]" />
                  <span className="font-bold text-[#111310]">packages/contracts/src/index.ts</span>
                </div>
                <span className="text-[#6E6B63]">OpenAPI Schemas · Validated</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between hover:bg-[#F5F1E8] transition-colors">
                <div className="flex items-center gap-2.5">
                  <Code className="w-4 h-4 text-[#111310]" />
                  <span className="font-bold text-[#111310]">packages/office-scene/src/index.ts</span>
                </div>
                <span className="text-[#6E6B63]">PixiJS Engine · Standalone</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between hover:bg-[#F5F1E8] transition-colors">
                <div className="flex items-center gap-2.5">
                  <Shield className="w-4 h-4 text-[#111310]" />
                  <span className="font-bold text-[#111310]">docs/architecture.md</span>
                </div>
                <span className="text-[#6E6B63]">System Architecture & Blueprints</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Settings */}
      {activeTab === "settings" && (
        <div className="p-6 sm:p-8">
          <div className="border border-[#DDD9CF] bg-white rounded-2xl p-6 space-y-6 shadow-xs">
            <div className="flex items-center justify-between pb-3 border-b border-[#DDD9CF]">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#111310]" />
                <h3 className="font-serif text-lg font-bold text-[#111310]">Workspace Settings & Policy</h3>
              </div>
            </div>

            <div className="border border-[#DDD9CF] rounded-xl overflow-hidden bg-white divide-y divide-[#DDD9CF] text-xs font-mono max-w-2xl">
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[#6E6B63]">Model Engine</span>
                <span className="font-bold text-[#111310]">gemini-2.5-pro / gpt-4o</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[#6E6B63]">Execution Mode</span>
                <span className="font-bold text-[#111310]">Planning Gate · Isolated Worktree</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[#6E6B63]">Streaming Transport</span>
                <span className="font-bold text-[#111310]">SSE (/api/v1/projects/:id/events)</span>
              </div>
              <div className="px-4 py-3 flex items-center justify-between">
                <span className="text-[#6E6B63]">Human Approval Gate</span>
                <span className="px-2 py-0.5 rounded bg-[#D2F832] text-[#111310] font-bold text-[10px]">
                  Enforced
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

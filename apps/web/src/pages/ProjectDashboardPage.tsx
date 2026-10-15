import React, { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import {
  Plus,
  BarChart2,
  Loader2,
  CheckCircle2,
  Clock,
  CheckSquare,
  Activity,
  Settings,
  FolderGit2,
  ExternalLink,
  Shield,
  Code,
  FileCode,
  Check,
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
      badge: "border-blue-300 text-blue-700 bg-blue-50",
      dot: "bg-blue-500",
    },
    {
      id: "M-1041",
      title: "Add mobile responsive layout",
      state: "Awaiting Review",
      role: "PRODUCT_MANAGER" as AgentRole,
      time: "2h ago",
      badge: "border-amber-300 text-amber-800 bg-amber-50",
      dot: "bg-amber-500",
    },
    {
      id: "M-1040",
      title: "Fix onboarding edge cases",
      state: "In Progress",
      role: "ENGINEER" as AgentRole,
      time: "4h ago",
      badge: "border-blue-300 text-blue-700 bg-blue-50",
      dot: "bg-blue-500",
    },
    {
      id: "M-1038",
      title: "Design settings page",
      state: "Not Started",
      role: "REVIEWER" as AgentRole,
      time: "1d ago",
      badge: "border-[#DDD9CF] text-[#6E6B63] bg-[#F5F1E8]",
      dot: "bg-[#8C887E]",
    },
    {
      id: "M-1037",
      title: "Add data export feature",
      state: "Completed",
      role: "ENGINEER" as AgentRole,
      time: "2d ago",
      badge: "border-emerald-300 text-emerald-800 bg-emerald-50",
      dot: "bg-emerald-500",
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
          {/* 4 Metric Cards Strip matching Reference 04 */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {/* 1. Total Missions */}
            <div className="p-4 bg-white border border-[#DDD9CF] rounded-2xl flex items-center justify-between shadow-xs">
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[#111310] leading-none">
                  {totalMissions}
                </div>
                <div className="text-xs text-[#6E6B63] mt-1 font-mono font-medium">
                  Total Missions
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-[#F5F1E8] border border-[#DDD9CF] flex items-center justify-center text-[#111310]">
                <BarChart2 className="w-4 h-4" />
              </div>
            </div>

            {/* 2. In Progress */}
            <div className="p-4 bg-white border border-[#DDD9CF] rounded-2xl flex items-center justify-between shadow-xs">
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[#111310] leading-none">
                  {inProgressMissions}
                </div>
                <div className="text-xs text-[#6E6B63] mt-1 font-mono font-medium">
                  In Progress
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-600">
                <Loader2 className="w-4 h-4" />
              </div>
            </div>

            {/* 3. Completed (Plan Approved) */}
            <div
              className="p-4 bg-white border border-[#DDD9CF] rounded-2xl flex items-center justify-between shadow-xs"
              title="Milestone 1 scopes plan approval; background execution continues in Milestone 2."
            >
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[#111310] leading-none">
                  {completedMissions}
                </div>
                <div className="text-xs text-[#6E6B63] mt-1 font-mono font-medium">
                  Completed
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-600">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>

            {/* 4. Awaiting Review */}
            <div className="p-4 bg-white border border-[#DDD9CF] rounded-2xl flex items-center justify-between shadow-xs">
              <div>
                <div className="text-2xl sm:text-3xl font-black text-[#111310] leading-none">
                  {awaitingReviewMissions}
                </div>
                <div className="text-xs text-[#6E6B63] mt-1 font-mono font-medium">
                  Awaiting Review
                </div>
              </div>
              <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-center text-amber-600">
                <Clock className="w-4 h-4" />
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
                          <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono flex items-center gap-1.5 border ${m.badge}`}>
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
                      <div className="py-8 text-center border border-dashed border-[#DDD9CF] rounded-xl space-y-2">
                        <div className="text-xs font-bold text-[#111310]">No active missions</div>
                        <p className="text-[11px] text-[#6E6B63] max-w-sm mx-auto">
                          Submit a prompt above to launch your first mission. Your agent team will decompose the spec, produce an architectural plan, and execute tasks.
                        </p>
                      </div>
                    ) : (
                      runs.slice(0, 6).map((r) => {
                        const isAwaiting = r.state === "AWAITING_APPROVAL";
                        const isInProgress = r.state === "PLANNING" || r.state === "QUEUED";
                        const isDone = r.state === "PLAN_APPROVED";
                        const badgeStyle = isAwaiting
                          ? "border-amber-300 text-amber-800 bg-amber-50"
                          : isInProgress
                          ? "border-blue-300 text-blue-700 bg-blue-50"
                          : isDone
                          ? "border-emerald-300 text-emerald-800 bg-emerald-50"
                          : "border-[#DDD9CF] text-[#6E6B63] bg-[#F5F1E8]";

                        const dotStyle = isAwaiting
                          ? "bg-amber-500"
                          : isInProgress
                          ? "bg-blue-500"
                          : isDone
                          ? "bg-emerald-500"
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
                              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono flex items-center gap-1.5 border ${badgeStyle}`}>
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
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono flex items-center gap-1.5 border border-blue-300 text-blue-700 bg-blue-50">
                    <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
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

                    {/* Stepped Phase Timeline */}
                    <div className="space-y-2.5 pt-1">
                      {/* Step 1: Define the work (Completed) */}
                      <div className="p-3 rounded-xl bg-[#F5F1E8] border border-[#DDD9CF] flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#111310]">Define the work</div>
                            <div className="text-[11px] text-[#6E6B63] mt-0.5">
                              Requirements and architectural goals analyzed.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#8C887E] shrink-0">12:14 PM</span>
                      </div>

                      {/* Step 2: Review the plan (Active / Awaiting approval) */}
                      <div className="p-3 rounded-xl bg-[#E8F89A]/40 border-2 border-[#D2F832] flex items-start justify-between gap-3 shadow-xs">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-[#D2F832] text-[#111310] border-2 border-[#111310] flex items-center justify-center shrink-0 mt-0.5 animate-pulse">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#111310]" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#111310] flex items-center gap-1.5">
                              <span>Review the plan</span>
                              <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                Awaiting approval
                              </span>
                            </div>
                            <div className="text-[11px] text-[#111310]/80 mt-0.5 leading-snug">
                              Review decomposed task plan before code implementation.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#111310] font-bold shrink-0">01:32 PM</span>
                      </div>

                      {/* Step 3: Build with approval */}
                      <div className="p-3 rounded-xl bg-white border border-[#DDD9CF] flex items-start justify-between gap-3 opacity-75">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-[#EAE5D9] text-[#8C887E] font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-[#DDD9CF]">
                            3
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#6E6B63]">Build with approval</div>
                            <div className="text-[11px] text-[#8C887E] mt-0.5">
                              Codex workbench execution with tool confirmations.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#8C887E] shrink-0">—</span>
                      </div>

                      {/* Step 4: Inspect the result */}
                      <div className="p-3 rounded-xl bg-white border border-[#DDD9CF] flex items-start justify-between gap-3 opacity-75">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-[#EAE5D9] text-[#8C887E] font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-[#DDD9CF]">
                            4
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#6E6B63]">Inspect the result</div>
                            <div className="text-[11px] text-[#8C887E] mt-0.5">
                              Verify diffs and automated test results.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#8C887E] shrink-0">—</span>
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

                    {/* Stepped Phase Timeline */}
                    <div className="space-y-2.5 pt-1">
                      {/* Step 1: Define the work */}
                      <div className="p-3 rounded-xl bg-[#F5F1E8] border border-[#DDD9CF] flex items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#111310]">Define the work</div>
                            <div className="text-[11px] text-[#6E6B63] mt-0.5">
                              Mission prompt accepted and queued.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#8C887E] shrink-0">
                          {new Date(activeRun.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                        </span>
                      </div>

                      {/* Step 2: Review the plan */}
                      <div className={`p-3 rounded-xl border flex items-start justify-between gap-3 ${
                        activeRun.state === "AWAITING_APPROVAL"
                          ? "bg-[#E8F89A]/40 border-2 border-[#D2F832] shadow-xs"
                          : activeRun.state === "PLAN_APPROVED"
                          ? "bg-[#F5F1E8] border-[#DDD9CF]"
                          : "bg-white border-[#DDD9CF]"
                      }`}>
                        <div className="flex items-start gap-2.5">
                          {activeRun.state === "PLAN_APPROVED" ? (
                            <div className="w-5 h-5 rounded-full bg-emerald-500 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-xs">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </div>
                          ) : (
                            <div className="w-5 h-5 rounded-full bg-[#D2F832] text-[#111310] border border-[#111310] flex items-center justify-center shrink-0 mt-0.5">
                              <span className="w-1.5 h-1.5 rounded-full bg-[#111310]" />
                            </div>
                          )}
                          <div>
                            <div className="text-xs font-bold text-[#111310] flex items-center gap-1.5">
                              <span>Review the plan</span>
                              {activeRun.state === "AWAITING_APPROVAL" && (
                                <span className="px-1.5 py-0.2 rounded text-[10px] font-mono font-bold bg-amber-100 text-amber-800 border border-amber-300">
                                  Awaiting approval
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-[#6E6B63] mt-0.5">
                              {currentPlan ? `${currentPlan.tasks.length} tasks generated.` : "Manager and PM proposing architectural breakdown."}
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Step 3: Build with approval */}
                      <div className="p-3 rounded-xl bg-white border border-[#DDD9CF] flex items-start justify-between gap-3 opacity-75">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-[#EAE5D9] text-[#8C887E] font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-[#DDD9CF]">
                            3
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#6E6B63]">Build with approval</div>
                            <div className="text-[11px] text-[#8C887E] mt-0.5">
                              Codex workbench execution with tool confirmations.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#8C887E] shrink-0">—</span>
                      </div>

                      {/* Step 4: Inspect the result */}
                      <div className="p-3 rounded-xl bg-white border border-[#DDD9CF] flex items-start justify-between gap-3 opacity-75">
                        <div className="flex items-start gap-2.5">
                          <div className="w-5 h-5 rounded-full bg-[#EAE5D9] text-[#8C887E] font-mono text-[10px] font-bold flex items-center justify-center shrink-0 mt-0.5 border border-[#DDD9CF]">
                            4
                          </div>
                          <div>
                            <div className="text-xs font-bold text-[#6E6B63]">Inspect the result</div>
                            <div className="text-[11px] text-[#8C887E] mt-0.5">
                              Verify diffs and automated test results.
                            </div>
                          </div>
                        </div>
                        <span className="font-mono text-[10px] text-[#8C887E] shrink-0">—</span>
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
                  <div className="text-xs text-[#8C887E] py-6 text-center border border-dashed border-[#DDD9CF] rounded-xl">
                    No mission active. Submit a prompt above to launch a new mission with your AI engineering team.
                  </div>
                )}
              </div>

              {/* Agent Team Roster */}
              <AgentRoster theme="paper" />

              {/* Agent Inspector if an agent is selected */}
              {selectedAgentId && <AgentDetailsPanel />}

              {/* Dashboard Office Companion Widget */}
              <DashboardOfficeCompanion projectId={effectiveProjectId} theme="paper" />

              {/* Editorial Quote Box matching Reference 04 */}
              <div className="rounded-2xl bg-[#EAE5D9]/70 border border-[#DDD9CF] p-4 flex items-center justify-between gap-4">
                <div className="font-serif italic text-sm text-[#111310] leading-snug">
                  <div>// A small team of agents.</div>
                  <div>A big place for ideas.</div>
                </div>
                <div className="text-right font-mono text-[9px] uppercase tracking-widest text-[#8C887E] shrink-0">
                  <div>MAKE IT REAL</div>
                  <div>TOGETHER</div>
                </div>
              </div>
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
                      <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-mono flex items-center gap-1.5 border ${m.badge}`}>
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
                      <span className="text-[11px] font-mono px-2.5 py-0.5 rounded-full bg-[#F5F1E8] text-[#111310] border border-[#DDD9CF]">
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

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="p-4 bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111310]">
                  <FileCode className="w-4 h-4 text-blue-600" />
                  <span>@daftar/contracts</span>
                </div>
                <p className="text-[11px] text-[#6E6B63] leading-relaxed">
                  Strict OpenAPI TypeScript schemas defining missions, approvals, and SSE envelopes.
                </p>
                <div className="text-[10px] font-mono text-emerald-700 font-bold">Validated 100%</div>
              </div>

              <div className="p-4 bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111310]">
                  <Code className="w-4 h-4 text-[#111310]" />
                  <span>@daftar/office-scene</span>
                </div>
                <p className="text-[11px] text-[#6E6B63] leading-relaxed">
                  Independent PixiJS office scene with waypoint graph pathfinding and decoupled render ticks.
                </p>
                <div className="text-[10px] font-mono text-emerald-700 font-bold">PixiJS v8 Ready</div>
              </div>

              <div className="p-4 bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl space-y-2">
                <div className="flex items-center gap-2 text-xs font-bold text-[#111310]">
                  <Shield className="w-4 h-4 text-purple-600" />
                  <span>Approval Policy</span>
                </div>
                <p className="text-[11px] text-[#6E6B63] leading-relaxed">
                  Human-in-the-loop approval gate. Architecture plans require user sign-off before code execution.
                </p>
                <div className="text-[10px] font-mono text-emerald-700 font-bold">Enforced</div>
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

            <div className="space-y-4 max-w-2xl text-xs">
              <div className="p-4 bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl space-y-2">
                <div className="font-bold text-[#111310]">Model Orchestration Engine</div>
                <p className="text-[#6E6B63] leading-relaxed">
                  Daftar multi-agent coordination powered by Google Gemini (Gemini 2.5 Pro for planning & architecture, Gemini 2.5 Flash for rapid tasks).
                </p>
                <div className="font-mono text-[11px] text-[#111310] font-bold">gemini-2.5-pro / gemini-2.5-flash</div>
              </div>

              <div className="p-4 bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl space-y-2">
                <div className="font-bold text-[#111310]">Approval Gates & Fencing</div>
                <p className="text-[#6E6B63] leading-relaxed">
                  Autonomous workers are constrained to planning in Milestone 1. Direct shell execution and repository write commands are blocked until Milestone 2.
                </p>
                <div className="flex items-center gap-2 text-emerald-700 font-mono text-[11px] font-bold">
                  <Check className="w-3.5 h-3.5" />
                  <span>Execution fence active</span>
                </div>
              </div>

              <div className="p-4 bg-[#F5F1E8] border border-[#DDD9CF] rounded-xl space-y-2">
                <div className="font-bold text-[#111310]">Live Office Streaming</div>
                <p className="text-[#6E6B63] leading-relaxed">
                  SSE stream with automatic exponential reconnect and idempotent run sequence application.
                </p>
                <div className="text-[#6E6B63] font-mono text-[11px]">SSE Endpoint: /api/v1/projects/:id/events</div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

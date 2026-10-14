import React, { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ChevronDown,
  Plus,
  BarChart2,
  Loader2,
  CheckCircle2,
  Clock,
  CheckSquare,
  FileText,
  Activity,
  Settings,
  FolderGit2,
} from "lucide-react";
import { api } from "../api/client";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { AgentRoster } from "../components/AgentRoster";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { DashboardOfficeCompanion } from "../components/DashboardOfficeCompanion";
import { MissionComposer } from "../components/MissionComposer";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import type { RunResponse } from "../types";

export const ProjectDashboardPage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const { currentProject, selectProject, isLoading, previewMode, disablePreviewMode } = useProjects();
  const { runSnapshot, isApprovalPending } = useOffice();

  const [activeTab, setActiveTab] = useState<
    "overview" | "missions" | "agents" | "activity" | "files" | "settings"
  >("overview");
  const [currentMissionTab, setCurrentMissionTab] = useState<
    "plan" | "tasks" | "files" | "activity"
  >("plan");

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

  if (!currentProject && isLoading) {
    return (
      <div className="flex-1 flex items-center justify-center p-12 text-[#8d93a5] font-mono text-xs">
        Loading workspace state...
      </div>
    );
  }

  // Derived real metrics vs preview fixture metrics
  const totalMissions = previewMode ? 12 : runs.length;
  const inProgressMissions = previewMode
    ? 3
    : runs.filter(
        (r) => r.state === "PLANNING" || r.state === "PLAN_APPROVED" || r.state === "QUEUED"
      ).length;
  const completedMissions = previewMode
    ? 8
    : runs.filter((r) => r.state === "PLAN_APPROVED").length;
  const awaitingReviewMissions = previewMode
    ? 1
    : runs.filter((r) => r.state === "AWAITING_APPROVAL").length;

  const currentPlan = runSnapshot?.current_plan;
  const activeRun = previewMode ? null : (runSnapshot?.run || runs[0] || null);

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto w-full space-y-6 font-sans select-none text-[#edebe6]">
      {/* Segregated Preview Fixture Banner */}
      {previewMode && (
        <div className="p-3 bg-amber-950/40 border border-amber-600/60 rounded-xl flex items-center justify-between text-xs text-amber-200">
          <div className="flex items-center gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 animate-pulse" />
            <span className="font-mono font-bold uppercase tracking-wider">
              Fixture Showcase Preview
            </span>
            <span className="text-amber-300/70 hidden sm:inline">
              — Demonstrating populated Reference 02 layout with mock fixtures.
            </span>
          </div>
          <button
            type="button"
            onClick={disablePreviewMode}
            className="font-mono text-[11px] underline hover:text-white"
          >
            Return to Live State
          </button>
        </div>
      )}

      {/* Project Header matching Reference 02 */}
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-mono text-[#8d93a5]">
              Project / {currentProject?.name || "personal-os"}
            </div>
            <h1 className="font-sans text-3xl font-bold text-white tracking-tight">
              {currentProject?.name || "personal-os"}
            </h1>
            <p className="text-xs text-[#8d93a5] max-w-xl">
              {currentProject?.description ||
                "A personal operating system for my ideas, tasks and knowledge."}
            </p>
          </div>

          {/* Action Bar matching Reference 02 */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-3.5 py-1.5 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] text-[#edebe6] border border-[#222738] text-xs font-semibold flex items-center gap-2 transition-colors"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400" />
              <span>Live Office</span>
              <ChevronDown className="w-3.5 h-3.5 text-[#8d93a5]" />
            </button>

            <a
              href="#composer"
              className="btn-neo bg-[#d2f832] hover:bg-[#c1e828] text-[#0c0e14] text-xs px-4 py-2 font-bold uppercase rounded-lg flex items-center gap-1.5 shadow-sm"
            >
              <Plus className="w-4 h-4 stroke-[3]" />
              <span>New Mission</span>
            </a>
          </div>
        </div>

        {/* Sub-navigation Tabs strip matching Reference 02 */}
        <div className="flex items-center gap-6 border-b border-[#1e2333] text-xs font-semibold">
          <button
            type="button"
            onClick={() => setActiveTab("overview")}
            className={`pb-2.5 transition-colors ${
              activeTab === "overview"
                ? "text-white border-b-2 border-[#d2f832]"
                : "text-[#8d93a5] hover:text-[#edebe6]"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("missions")}
            className={`pb-2.5 transition-colors ${
              activeTab === "missions"
                ? "text-white border-b-2 border-[#d2f832]"
                : "text-[#8d93a5] hover:text-[#edebe6]"
            }`}
          >
            Missions {!previewMode && runs.length > 0 && `(${runs.length})`}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("agents")}
            className={`pb-2.5 transition-colors ${
              activeTab === "agents"
                ? "text-white border-b-2 border-[#d2f832]"
                : "text-[#8d93a5] hover:text-[#edebe6]"
            }`}
          >
            Agents
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("activity")}
            className={`pb-2.5 transition-colors ${
              activeTab === "activity"
                ? "text-white border-b-2 border-[#d2f832]"
                : "text-[#8d93a5] hover:text-[#edebe6]"
            }`}
          >
            Activity
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("files")}
            className={`pb-2.5 transition-colors ${
              activeTab === "files"
                ? "text-white border-b-2 border-[#d2f832]"
                : "text-[#8d93a5] hover:text-[#edebe6]"
            }`}
          >
            Files
          </button>
          <button
            type="button"
            onClick={() => setActiveTab("settings")}
            className={`pb-2.5 transition-colors ${
              activeTab === "settings"
                ? "text-white border-b-2 border-[#d2f832]"
                : "text-[#8d93a5] hover:text-[#edebe6]"
            }`}
          >
            Settings
          </button>
        </div>
      </div>

      {/* Human Approval Gate if Awaiting Decision */}
      {isApprovalPending && (
        <ApprovalPanel
          approvalId={runSnapshot?.pending_approval?.id}
          expectedVersion={currentPlan?.version || 1}
        />
      )}

      {/* Tab Content Display */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Top Row Main Grid: Metric Cards + Composer (Left) & Live Office Companion (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Section (approx 62% width): Metric cards strip + Mission composer */}
            <div className="lg:col-span-8 space-y-4">
              {/* 4 Metric Cards Strip deriving from real data or preview fixtures */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {/* 1. Total Missions */}
                <div className="p-3.5 bg-[#141722] border border-[#222738] rounded-xl flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-black text-white leading-none">
                      {totalMissions}
                    </div>
                    <div className="text-[11px] text-[#8d93a5] mt-1 font-medium">
                      Total Missions
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-lg bg-[#1a1f2e] flex items-center justify-center text-[#d2f832]">
                    <BarChart2 className="w-4 h-4" />
                  </div>
                </div>

                {/* 2. In Progress */}
                <div className="p-3.5 bg-[#141722] border border-[#222738] rounded-xl flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-black text-white leading-none">
                      {inProgressMissions}
                    </div>
                    <div className="text-[11px] text-[#8d93a5] mt-1 font-medium">
                      In Progress
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-lg bg-[#1a1f2e] flex items-center justify-center text-blue-400">
                    <Loader2 className="w-4 h-4" />
                  </div>
                </div>

                {/* 3. Completed */}
                <div className="p-3.5 bg-[#141722] border border-[#222738] rounded-xl flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-black text-white leading-none">
                      {completedMissions}
                    </div>
                    <div className="text-[11px] text-[#8d93a5] mt-1 font-medium">
                      Completed
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-lg bg-[#1a1f2e] flex items-center justify-center text-emerald-400">
                    <CheckCircle2 className="w-4 h-4" />
                  </div>
                </div>

                {/* 4. Awaiting Review */}
                <div className="p-3.5 bg-[#141722] border border-[#222738] rounded-xl flex items-center justify-between">
                  <div>
                    <div className="text-2xl font-black text-white leading-none">
                      {awaitingReviewMissions}
                    </div>
                    <div className="text-[11px] text-[#8d93a5] mt-1 font-medium">
                      Awaiting Review
                    </div>
                  </div>
                  <div className="w-8 h-8 rounded-lg bg-[#1a1f2e] flex items-center justify-center text-amber-400">
                    <Clock className="w-4 h-4" />
                  </div>
                </div>
              </div>

              {/* Mission Composer */}
              <div id="composer">
                <MissionComposer onMissionCreated={() => loadRuns()} />
              </div>
            </div>

            {/* Right Section (approx 38% width): Top-Right Live Office Companion Widget matching Reference 02 */}
            <div className="lg:col-span-4">
              <DashboardOfficeCompanion projectId={effectiveProjectId} />
            </div>
          </div>

          {/* Bottom Two-Column Workbench matching Reference 02 exact layout */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Column (approx 60% width): Active Missions & Recent Activity */}
            <div className="lg:col-span-7 space-y-6">
              {/* Active Missions Card */}
              <div className="border border-[#222738] bg-[#141722] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#222738]">
                  <h3 className="font-bold text-sm text-[#edebe6]">Active Missions</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("missions")}
                    className="text-xs text-blue-400 hover:underline flex items-center gap-1"
                  >
                    <span>View all</span>
                    <span>→</span>
                  </button>
                </div>

                {/* Preview Mode Showcase Missions */}
                {previewMode ? (
                  <div className="space-y-1">
                    {[
                      { id: "M-1042", title: "Improve authentication flow", state: "In Progress", role: "ENGINEER", note: "Implementing endpoints...", time: "12m ago", badge: "bg-blue-950 text-blue-300 border-blue-800" },
                      { id: "M-1041", title: "Add mobile responsive layout", state: "Awaiting Review", role: "PRODUCT_MANAGER", note: "Ready for review", time: "2h ago", badge: "bg-amber-950 text-amber-300 border-amber-800" },
                      { id: "M-1040", title: "Fix onboarding edge cases", state: "In Progress", role: "ENGINEER", note: "Working on task 3/5", time: "4h ago", badge: "bg-blue-950 text-blue-300 border-blue-800" },
                      { id: "M-1038", title: "Design settings page", state: "Not Started", role: "REVIEWER", note: "Queued", time: "1d ago", badge: "bg-zinc-800 text-zinc-300 border-zinc-700" },
                      { id: "M-1037", title: "Add data export feature", state: "Completed", role: "ENGINEER", note: "Merged", time: "2d ago", badge: "bg-emerald-950 text-emerald-300 border-emerald-800" },
                    ].map((m) => (
                      <Link
                        key={m.id}
                        to={`/app/projects/${effectiveProjectId}/missions/${m.id.toLowerCase()}`}
                        className="w-full p-2.5 rounded-lg hover:bg-[#1a1e2d] transition-colors flex items-center justify-between gap-3 text-left group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-mono text-[#8d93a5] shrink-0">#{m.id}</span>
                          <span className="text-xs font-bold text-[#edebe6] group-hover:text-white truncate">
                            {m.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${m.badge}`}>
                            ● {m.state}
                          </span>
                          <span className="text-[11px] text-[#5a627a] shrink-0">{m.time}</span>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  /* Real Live Missions from PostgreSQL API */
                  <div className="space-y-1">
                    {isLoadingRuns ? (
                      <div className="py-6 text-center text-xs text-[#8d93a5] flex items-center justify-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                        <span>Fetching real mission records...</span>
                      </div>
                    ) : runs.length === 0 ? (
                      <div className="py-8 text-center border border-dashed border-[#222738] rounded-xl space-y-2">
                        <div className="text-xs font-bold text-[#edebe6]">No active missions</div>
                        <p className="text-[11px] text-[#8d93a5] max-w-sm mx-auto">
                          Submit a prompt above to launch your first mission. Your agent team will decompose the spec, produce an architectural plan, and execute tasks.
                        </p>
                      </div>
                    ) : (
                      runs.slice(0, 6).map((r) => {
                        const isAwaiting = r.state === "AWAITING_APPROVAL";
                        const isInProgress = r.state === "PLANNING" || r.state === "QUEUED";
                        const isDone = r.state === "PLAN_APPROVED";
                        const badgeStyle = isAwaiting
                          ? "bg-amber-950 text-amber-300 border-amber-800"
                          : isInProgress
                          ? "bg-blue-950 text-blue-300 border-blue-800"
                          : isDone
                          ? "bg-emerald-950 text-emerald-300 border-emerald-800"
                          : "bg-zinc-800 text-zinc-300 border-zinc-700";

                        return (
                          <Link
                            key={r.id}
                            to={`/app/projects/${effectiveProjectId}/missions/${r.id}`}
                            className="w-full p-2.5 rounded-lg hover:bg-[#1a1e2d] transition-colors flex items-center justify-between gap-3 text-left group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="text-xs font-mono text-[#8d93a5] shrink-0">
                                #{r.id.slice(0, 8)}
                              </span>
                              <span className="text-xs font-bold text-[#edebe6] group-hover:text-white truncate">
                                {r.title || r.request_text.slice(0, 48)}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-semibold border ${badgeStyle}`}>
                                ● {r.state.replace("_", " ")}
                              </span>
                              <span className="text-[11px] text-[#5a627a] shrink-0">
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
              <div className="border border-[#222738] bg-[#141722] rounded-xl p-5 space-y-3">
                <div className="flex items-center justify-between pb-2 border-b border-[#222738]">
                  <h3 className="font-bold text-sm text-[#edebe6]">Recent Activity</h3>
                  <button
                    type="button"
                    onClick={() => setActiveTab("activity")}
                    className="text-xs text-blue-400 hover:underline flex items-center gap-1"
                  >
                    <span>View all</span>
                    <span>→</span>
                  </button>
                </div>

                {previewMode ? (
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3">
                        <div className="w-6 h-6 rounded bg-[#1a1f2e] text-[#d2f832] flex items-center justify-center shrink-0 mt-0.5">
                          <Plus className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <div className="font-bold text-[#edebe6]">Mission created</div>
                          <div className="text-[11px] text-[#8d93a5]">
                            Add real-time event streaming for agent updates
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#5a627a]">2h ago</span>
                    </div>

                    <div className="flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3">
                        <div className="w-6 h-6 rounded bg-[#1a1f2e] text-blue-400 flex items-center justify-center shrink-0 mt-0.5">
                          <FileText className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <div className="font-bold text-[#edebe6]">Plan approved</div>
                          <div className="text-[11px] text-[#8d93a5]">
                            Implementation plan verified by lead
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#5a627a]">4h ago</span>
                    </div>

                    <div className="flex items-start justify-between gap-3 text-xs">
                      <div className="flex items-start gap-3">
                        <div className="w-6 h-6 rounded bg-[#1a1f2e] text-emerald-400 flex items-center justify-center shrink-0 mt-0.5">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                        </div>
                        <div>
                          <div className="font-bold text-[#edebe6]">Mission completed</div>
                          <div className="text-[11px] text-[#8d93a5]">
                            Design the new landing page
                          </div>
                        </div>
                      </div>
                      <span className="text-[11px] text-[#5a627a]">1d ago</span>
                    </div>
                  </div>
                ) : (
                  <div className="p-4 text-center text-xs text-[#8d93a5]">
                    {runs.length > 0 ? (
                      <span>Agent execution trail persists in PostgreSQL and streams live via SSE bus.</span>
                    ) : (
                      <span>No activity logged yet. Launch a mission above to stream agent operations.</span>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Right Column (approx 40% width): Agent Team & Current Mission */}
            <div className="lg:col-span-5 space-y-6">
              {/* Agent Team Roster */}
              <AgentRoster />

              {/* Current Mission Card matching Reference 02 */}
              <div className="border border-[#222738] bg-[#141722] rounded-xl p-5 space-y-4">
                <div className="flex items-center justify-between pb-2 border-b border-[#222738]">
                  <h3 className="font-bold text-sm text-[#edebe6]">Current Mission</h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-blue-950 text-blue-300 border border-blue-800">
                    {previewMode ? "● In Progress" : activeRun ? `● ${activeRun.state.replace("_", " ")}` : "● Standby"}
                  </span>
                </div>

                {previewMode ? (
                  <>
                    <div>
                      <h4 className="font-bold text-base text-white">
                        Improve authentication flow
                      </h4>
                      <p className="text-xs text-[#8d93a5] mt-1">
                        Simplify the login experience and add social authentication options.
                      </p>
                    </div>

                    {/* Assigned Agent Block matching Reference 02 */}
                    <div className="p-3 bg-[#0c0e14] border border-[#222738] rounded-lg flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5">
                          <AgentPixelAvatar role="ENGINEER" variant="face" size={24} />
                        </div>
                        <div>
                          <div className="text-[10px] text-[#8d93a5]">Assigned Agent</div>
                          <div className="text-xs font-bold text-[#edebe6] flex items-center gap-1.5">
                            <span>Engineer</span>
                            <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                            <span className="text-[10px] text-blue-300 font-normal">Working</span>
                          </div>
                        </div>
                      </div>
                      <button
                        type="button"
                        className="px-2.5 py-1 text-xs border border-[#282e42] hover:bg-[#1a1e2d] text-[#edebe6] rounded-md transition-colors"
                      >
                        Change
                      </button>
                    </div>

                    {/* Mini Tabs: Plan, Tasks, Files, Activity */}
                    <div className="flex items-center gap-4 border-b border-[#1e2333] text-xs font-semibold">
                      <button
                        type="button"
                        onClick={() => setCurrentMissionTab("plan")}
                        className={`pb-1.5 transition-colors ${
                          currentMissionTab === "plan"
                            ? "text-white border-b-2 border-[#d2f832]"
                            : "text-[#8d93a5] hover:text-[#edebe6]"
                        }`}
                      >
                        Plan
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentMissionTab("tasks")}
                        className={`pb-1.5 transition-colors ${
                          currentMissionTab === "tasks"
                            ? "text-white border-b-2 border-[#d2f832]"
                            : "text-[#8d93a5] hover:text-[#edebe6]"
                        }`}
                      >
                        Tasks
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentMissionTab("files")}
                        className={`pb-1.5 transition-colors ${
                          currentMissionTab === "files"
                            ? "text-white border-b-2 border-[#d2f832]"
                            : "text-[#8d93a5] hover:text-[#edebe6]"
                        }`}
                      >
                        Files
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentMissionTab("activity")}
                        className={`pb-1.5 transition-colors ${
                          currentMissionTab === "activity"
                            ? "text-white border-b-2 border-[#d2f832]"
                            : "text-[#8d93a5] hover:text-[#edebe6]"
                        }`}
                      >
                        Activity
                      </button>
                    </div>

                    {/* Plan Checklist matching Reference 02 */}
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center gap-2.5 text-[#edebe6]">
                        <span className="w-4 h-4 rounded bg-[#d2f832] text-[#0c0e14] flex items-center justify-center font-bold text-[10px]">
                          ✓
                        </span>
                        <span>Analyze current auth flow</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-[#8d93a5]">
                        <span className="w-4 h-4 rounded border border-[#333a4f] flex items-center justify-center" />
                        <span>Design improved flow</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-[#8d93a5]">
                        <span className="w-4 h-4 rounded border border-[#333a4f] flex items-center justify-center" />
                        <span>Implement social providers</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-[#8d93a5]">
                        <span className="w-4 h-4 rounded border border-[#333a4f] flex items-center justify-center" />
                        <span>Add tests</span>
                      </div>
                      <div className="flex items-center gap-2.5 text-[#8d93a5]">
                        <span className="w-4 h-4 rounded border border-[#333a4f] flex items-center justify-center" />
                        <span>Request review</span>
                      </div>
                    </div>

                    {/* Progress bar matching Reference 02 */}
                    <div className="space-y-1.5 pt-2 border-t border-[#1e2333]">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-[#8d93a5]">Progress</span>
                        <span className="text-[#edebe6] font-bold">20%</span>
                      </div>
                      <div className="w-full h-1.5 bg-[#0c0e14] rounded-full overflow-hidden">
                        <div className="h-full bg-emerald-400 rounded-full" style={{ width: "20%" }} />
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-[#5a627a]">
                        <span>1 / 5 tasks</span>
                        <span>Updated 12 minutes ago</span>
                      </div>
                    </div>
                  </>
                ) : activeRun ? (
                  <>
                    <div>
                      <h4 className="font-bold text-base text-white">
                        {activeRun.title || activeRun.request_text.slice(0, 48)}
                      </h4>
                      <p className="text-xs text-[#8d93a5] mt-1 leading-relaxed">
                        {activeRun.request_text}
                      </p>
                    </div>

                    {currentPlan?.tasks && currentPlan.tasks.length > 0 ? (
                      <div className="space-y-2 text-xs">
                        {currentPlan.tasks.map((task, idx) => (
                          <div key={task.id} className="flex items-center gap-2.5 text-[#edebe6]">
                            <span className="w-4 h-4 rounded bg-[#1e2333] border border-[#2d344d] flex items-center justify-center font-mono text-[10px] text-[#8d93a5]">
                              {idx + 1}
                            </span>
                            <span className="truncate">{task.title}</span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <p className="text-xs text-[#8d93a5]">
                        State: <span className="text-white font-mono font-bold">{activeRun.state}</span>. Awaiting agent plan generation.
                      </p>
                    )}

                    <div className="pt-2 border-t border-[#1e2333]">
                      <Link
                        to={`/app/projects/${effectiveProjectId}/missions/${activeRun.id}`}
                        className="text-xs font-semibold text-[#d2f832] hover:underline flex items-center gap-1"
                      >
                        <span>Open Mission Console</span>
                        <span>→</span>
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-[#8d93a5] py-4 text-center">
                    No mission active. Submit a prompt above to launch a new mission with your AI engineering team.
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab: Missions */}
      {activeTab === "missions" && (
        <div className="border border-[#222738] bg-[#141722] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#222738]">
            <div className="flex items-center gap-2">
              <CheckSquare className="w-4 h-4 text-[#d2f832]" />
              <h3 className="font-bold text-sm text-[#edebe6]">All Project Missions</h3>
            </div>
            <span className="text-xs text-[#8d93a5]">
              {previewMode ? "5 Missions" : `${runs.length} Missions`}
            </span>
          </div>

          <div className="space-y-2">
            {previewMode ? (
              [
                { id: "M-1042", title: "Improve authentication flow", state: "In Progress", agent: "Dev Patel", time: "12m ago" },
                { id: "M-1041", title: "Add mobile responsive layout", state: "Awaiting Review", agent: "Marcus Chen", time: "2h ago" },
                { id: "M-1040", title: "Fix onboarding edge cases", state: "In Progress", agent: "Dev Patel", time: "4h ago" },
                { id: "M-1038", title: "Design settings page", state: "Not Started", agent: "Aisha Khan", time: "1d ago" },
                { id: "M-1037", title: "Add data export feature", state: "Completed", agent: "Dev Patel", time: "2d ago" },
              ].map((m) => (
                <Link
                  key={m.id}
                  to={`/app/projects/${effectiveProjectId}/missions/${m.id.toLowerCase()}`}
                  className="p-3 bg-[#0c0e14] hover:bg-[#1a1e2d] border border-[#1e2333] rounded-lg flex items-center justify-between transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[#d2f832]">#{m.id}</span>
                      <span className="text-xs font-bold text-[#edebe6]">{m.title}</span>
                    </div>
                    <div className="text-[11px] text-[#8d93a5]">Assigned: {m.agent} • {m.time}</div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1e2333] text-[#edebe6]">
                    {m.state}
                  </span>
                </Link>
              ))
            ) : runs.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#8d93a5]">
                No missions created yet for this project.
              </div>
            ) : (
              runs.map((m) => (
                <Link
                  key={m.id}
                  to={`/app/projects/${effectiveProjectId}/missions/${m.id}`}
                  className="p-3 bg-[#0c0e14] hover:bg-[#1a1e2d] border border-[#1e2333] rounded-lg flex items-center justify-between transition-colors"
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-[#d2f832]">#{m.id.slice(0, 8)}</span>
                      <span className="text-xs font-bold text-[#edebe6]">{m.title || m.request_text.slice(0, 48)}</span>
                    </div>
                    <div className="text-[11px] text-[#8d93a5]">
                      Created: {new Date(m.created_at).toLocaleDateString()} {new Date(m.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                    </div>
                  </div>
                  <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#1e2333] text-[#edebe6]">
                    {m.state}
                  </span>
                </Link>
              ))
            )}
          </div>
        </div>
      )}

      {/* Tab: Agents */}
      {activeTab === "agents" && (
        <div className="space-y-6">
          <AgentRoster />
        </div>
      )}

      {/* Tab: Activity */}
      {activeTab === "activity" && (
        <div className="border border-[#222738] bg-[#141722] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#222738]">
            <div className="flex items-center gap-2">
              <Activity className="w-4 h-4 text-[#d2f832]" />
              <h3 className="font-bold text-sm text-[#edebe6]">Audit Trail & Event Log</h3>
            </div>
            <span className="text-xs text-[#8d93a5]">SSE Live Bus</span>
          </div>
          <p className="text-xs text-[#8d93a5]">
            Real-time event logs are persisted in PostgreSQL and streamed to both the command dashboard and the living pixel office.
          </p>
        </div>
      )}

      {/* Tab: Files */}
      {activeTab === "files" && (
        <div className="border border-[#222738] bg-[#141722] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#222738]">
            <div className="flex items-center gap-2">
              <FolderGit2 className="w-4 h-4 text-[#d2f832]" />
              <h3 className="font-bold text-sm text-[#edebe6]">Project Repository Context</h3>
            </div>
          </div>
          <p className="text-xs text-[#8d93a5]">
            Indexed files and architectural contracts for {currentProject?.name || "personal-os"}.
          </p>
        </div>
      )}

      {/* Tab: Settings */}
      {activeTab === "settings" && (
        <div className="border border-[#222738] bg-[#141722] rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-[#222738]">
            <div className="flex items-center gap-2">
              <Settings className="w-4 h-4 text-[#d2f832]" />
              <h3 className="font-bold text-sm text-[#edebe6]">Project Settings</h3>
            </div>
          </div>
          <p className="text-xs text-[#8d93a5]">
            Configure autonomous worker fencing, approvals thresholds, and model parameters.
          </p>
        </div>
      )}
    </div>
  );
};

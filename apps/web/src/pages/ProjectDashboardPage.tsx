import { NeedsMe } from "../components/NeedsMe";
import React, { useEffect, useState, useCallback, useRef } from "react";
import { useParams, useLocation, useNavigate, Link } from "react-router-dom";
import {
  Plus,
  Loader2,
  CheckCircle2,
  ExternalLink,
  FileText,
  Code,
  ArrowLeft,
} from "lucide-react";
import { api } from "../api/client";
import { RepositoryBrowser } from "../components/RepositoryBrowser";
import { useAuth } from "../context/AuthContext";
import { ProjectReferenceIndex } from "../components/ProjectReferenceIndex";
import { ProjectTeamPanel } from "../components/ProjectTeamPanel";
import { ProjectSettingsSheet } from "../components/ProjectSettingsSheet";
import { SubsectionArt } from "../components/SubsectionArt";
import { AgentDetailsPanel } from "../components/AgentDetailsPanel";
import { AgentRoster } from "../components/AgentRoster";
import { OfficeEngineeringTeam as ProjectEngineeringTeam } from "../components/EngineeringTeam";
import { ApprovalPanel } from "../components/ApprovalPanel";
import { DashboardOfficeCompanion } from "../components/DashboardOfficeCompanion";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { MissionComposer } from "../components/MissionComposer";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import type { AgentRole, EventEnvelope, RunResponse } from "../types";

export const ProjectDashboardPage: React.FC = () => {
  const auth = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const { projectId } = useParams<{ projectId: string }>();
  const {
    currentProject,
    selectProject,
    isLoading,
    previewMode,
    disablePreviewMode,
  } = useProjects();
  const { runSnapshot, events, isApprovalPending, selectedAgentId, setActiveRunId } = useOffice();

  const [activeTab, setActiveTab] = useState<
    "overview" | "missions" | "agents" | "activity" | "files" | "settings" | "team"
  >("overview");

  const tabStrip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const revealSelectedTab = () => {
      const strip = tabStrip.current;
      const selected = strip?.querySelector<HTMLButtonElement>(
        '[aria-pressed="true"]',
      );
      if (!strip || !selected || strip.scrollWidth <= strip.clientWidth) return;
      strip.scrollTo?.({
        left:
          selected.offsetLeft - (strip.clientWidth - selected.clientWidth) / 2,
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    };
    revealSelectedTab();
    window.addEventListener("resize", revealSelectedTab);
    return () => window.removeEventListener("resize", revealSelectedTab);
  }, [activeTab]);

  const selectTab = (tab: typeof activeTab) => {
    setActiveTab(tab);
    navigate(`${location.pathname}${location.search}#${tab}`, {
      replace: true,
    });
  };

  const [missionsFilter, setMissionsFilter] = useState<
    "all" | "in_progress" | "review" | "approved"
  >("all");

  const effectiveProjectId =
    projectId || currentProject?.id || "10000000-0000-4000-8000-000000000001";

  // Real missions from backend
  const [storedRuns, setRuns] = useState<RunResponse[]>([]);
  const liveRun = runSnapshot?.run.project_id === effectiveProjectId ? runSnapshot.run : null;
  const runs = storedRuns.map((run) => liveRun?.id === run.id ? liveRun : run);
  const latestRunId = storedRuns[0]?.id;
  const latestBuildEvent = [...events].reverse().find(
    (event) => event.run_id === latestRunId && event.type.startsWith("build."),
  );
  const buildStatuses: Partial<Record<EventEnvelope["type"], string>> = {
    "build.queued": "Queued",
    "build.started": "Generating changes",
    "build.ready": "Changes ready",
    "build.failed": "Generation failed",
    "build.cancelled": "Cancelled",
  };
  const buildStatus = latestBuildEvent ? buildStatuses[latestBuildEvent.type] ?? "Not started" : "Not started";
  const latestVerification = [...events].reverse().find(event =>
    event.run_id === latestRunId && event.type.startsWith("verification.") &&
    (!latestBuildEvent || event.run_seq > latestBuildEvent.run_seq) &&
    (!latestBuildEvent?.payload.build_id || event.payload.build_id === latestBuildEvent.payload.build_id),
  );
  const verificationStatuses: Partial<Record<EventEnvelope["type"], string>> = {
    "verification.queued": "Queued", "verification.started": "Running checks",
    "verification.completed": "Checks passed", "verification.failed": "Checks stopped",
    "verification.cancelled": "Cancelled",
  };
  const verificationStatus = latestVerification
    ? latestBuildEvent?.payload.build_id ? verificationStatuses[latestVerification.type] ?? "Review checks" : "Review checks"
    : "Pending";

  useEffect(() => {
    if (!previewMode && latestRunId) setActiveRunId(latestRunId);
  }, [latestRunId, previewMode, setActiveRunId]);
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
    const hash = location.hash.replace("#", "");
    if (hash === "team" && (!auth?.enabled || previewMode)) {
      setActiveTab("overview");
      return;
    }
    if (
      [
        "overview",
        "missions",
        "agents",
        "activity",
        "files",
        "settings",
        "team",
      ].includes(hash)
    ) {
      setActiveTab(hash as typeof activeTab);
    } else if (!hash || hash === "composer") {
      setActiveTab("overview");
    }
  }, [location.hash, auth?.enabled, previewMode]);

  useEffect(() => {
    if (location.hash !== "#composer" || activeTab !== "overview") return;
    const frame = requestAnimationFrame(() => {
      document.getElementById("mission-prompt")?.focus({ preventScroll: true });
      document.getElementById("composer")?.scrollIntoView?.({
        block: "center",
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [location.hash, activeTab]);

  const openOfficeInNewWindow = () => {
    const url = `/app/projects/${effectiveProjectId}/office?window=true${previewMode ? "&preview=true" : ""}`;
    const popup = window.open(
      url,
      `daftar_office_${effectiveProjectId}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no",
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
    : runs.filter((r) => r.state === "PLANNING" || r.state === "QUEUED").length;
  const completedMissions = previewMode
    ? 8
    : runs.filter((r) => r.state === "PLAN_APPROVED").length;
  const awaitingReviewMissions = previewMode
    ? 1
    : runs.filter((r) => r.state === "AWAITING_APPROVAL").length;

  const currentPlan =
    runSnapshot?.current_plan ||
    (previewMode ? FIXTURE_RUN_SNAPSHOT.current_plan : null);
  const activeRun = previewMode
    ? FIXTURE_RUN_SNAPSHOT.run
    : liveRun || runs[0] || null;

  // Preview missions matching Reference 04 / Reference 02 exact rows
  const previewMissions = [
    {
      id: "M-1042",
      title: "Improve authentication flow",
      state: "In Progress",
      role: "ENGINEER" as AgentRole,
      time: "12m ago",
      badge: "border-studio-ink text-studio-ink bg-studio-paper",
      dot: "bg-studio-paper",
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
      badge: "border-studio-ink text-studio-ink bg-studio-paper",
      dot: "bg-studio-paper",
    },
    {
      id: "M-1038",
      title: "Design settings page",
      state: "Not Started",
      role: "REVIEWER" as AgentRole,
      time: "1d ago",
      badge: "border-studio-line text-studio-muted bg-white",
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
      <div className="flex-1 flex items-center justify-center p-12 text-studio-muted font-mono text-xs">
        Loading workspace state...
      </div>
    );
  }

  return (
    <div
      id="dashboard-scroll-canvas"
      className="project-dashboard flex-1 overflow-y-auto w-full bg-studio-paper text-studio-ink font-sans selection:bg-studio-yellow selection:text-studio-ink"
    >
      {/* Segregated Preview Fixture Banner */}
      {previewMode && (
        <div className="project-preview-notice workspace-notice">
          <div className="flex items-center gap-2">
            <span className="font-medium">Sample data</span>
          </div>
          <button
            type="button"
            onClick={disablePreviewMode}
            className="font-mono text-[11px] underline hover:text-black font-semibold"
          >
            Exit preview
          </button>
        </div>
      )}

      {/* Masthead & Sub Navigation Tabs Bar matching Reference 04 */}
      <div className="project-masthead px-6 sm:px-8 pt-6 pb-0 border-b border-studio-line space-y-4 bg-studio-paper">
        <Link
          to={`/app${previewMode ? "?preview=true" : ""}`}
          className="project-backlink"
          aria-label="Back to projects"
        >
          <ArrowLeft size={14} />
          Projects
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-studio-ink flex items-center">
              <span>
                {currentProject?.name ? currentProject.name : "Missions"}
              </span>
            </h1>
            {activeTab === "overview" && currentProject?.description && (
              <p className="text-xs sm:text-sm text-studio-muted max-w-2xl leading-relaxed">
                {currentProject.description}
              </p>
            )}
          </div>

          {/* Action Bar */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="studio-button project-open-office"
            >
              <span>Live Office</span>
              <ExternalLink className="w-3.5 h-3.5 text-studio-muted" />
            </button>

            <a href="#composer" className="studio-button button-yellow">
              <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
              <span>New mission</span>
            </a>
          </div>
        </div>

        {/* Sub-navigation Tabs Strip */}
        <div
          ref={tabStrip}
          aria-label="Project sections"
          className="dashboard-tabs flex items-center text-sm overflow-x-auto"
        >
          <button
            type="button"
            aria-pressed={activeTab === "overview"}
            onClick={() => selectTab("overview")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "overview"
                ? "text-studio-ink border-b-2 border-studio-ink font-bold"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            Overview
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "missions"}
            onClick={() => selectTab("missions")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "missions"
                ? "text-studio-ink border-b-2 border-studio-ink font-bold"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            Missions {!previewMode && runs.length > 0 && `(${runs.length})`}
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "agents"}
            onClick={() => selectTab("agents")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "agents"
                ? "text-studio-ink border-b-2 border-studio-ink font-bold"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            Agents
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "activity"}
            onClick={() => selectTab("activity")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "activity"
                ? "text-studio-ink border-b-2 border-studio-ink font-bold"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            Activity
          </button>
          <button
            type="button"
            aria-pressed={activeTab === "files"}
            onClick={() => selectTab("files")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "files"
                ? "text-studio-ink border-b-2 border-studio-ink font-bold"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            Files
          </button>
          {auth?.enabled && !previewMode && <button type="button" aria-pressed={activeTab === "team"} onClick={() => selectTab("team")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${activeTab === "team" ? "text-studio-ink border-b-2 border-studio-ink font-bold" : "text-studio-muted hover:text-studio-ink"}`}>Team</button>}
          <button
            type="button"
            aria-pressed={activeTab === "settings"}
            onClick={() => selectTab("settings")}
            className={`pb-3 font-medium transition-colors whitespace-nowrap ${
              activeTab === "settings"
                ? "text-studio-ink border-b-2 border-studio-ink font-bold"
                : "text-studio-muted hover:text-studio-ink"
            }`}
          >
            Settings
          </button>
        </div>
      </div>

      {/* Human Approval Gate if Awaiting Decision */}
      {isApprovalPending && activeTab === "overview" && (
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
          {!previewMode && effectiveProjectId && <NeedsMe revision={events.at(-1)?.event_id} key={effectiveProjectId} project={effectiveProjectId} />}
          {/* Editorial Metric Strip */}
          <div className="dashboard-metrics bg-white border border-studio-line rounded-xl grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-studio-line shadow-xs">
            {/* 1. Total Missions */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <span className="text-[11px] text-studio-muted font-mono uppercase tracking-wider">
                Total Missions
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-studio-ink mt-1">
                {totalMissions}
              </div>
            </div>

            {/* 2. In Progress */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <span className="text-[11px] text-studio-muted font-mono uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-studio-paper" />
                In Progress
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-studio-ink mt-1">
                {inProgressMissions}
              </div>
            </div>

            {/* 3. Completed (Plan Approved) */}
            <div
              className="p-4 sm:p-5 flex flex-col justify-between"
              title="Approved plans"
            >
              <span className="text-[11px] text-studio-muted font-mono uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                Plans approved
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-studio-ink mt-1">
                {completedMissions}
              </div>
            </div>

            {/* 4. Awaiting Review */}
            <div className="p-4 sm:p-5 flex flex-col justify-between">
              <span className="text-[11px] text-studio-muted font-mono uppercase tracking-wider flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-amber-600" />
                Awaiting Review
              </span>
              <div className="text-2xl sm:text-3xl font-bold font-serif text-studio-ink mt-1">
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
                <MissionComposer
                  theme="paper"
                  onMissionCreated={() => loadRuns()}
                />
              </div>

              {/* Active Missions Card */}
              <div className="mission-ledger border border-studio-line bg-white rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-studio-line">
                  <h3 className="font-serif text-lg font-bold text-studio-ink">
                    Active Missions
                  </h3>
                  <button
                    type="button"
                    onClick={() => selectTab("missions")}
                    className="text-xs text-studio-ink hover:underline flex items-center gap-1 font-mono font-medium"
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
                        className="w-full p-3 rounded-xl hover:bg-studio-paper border border-transparent hover:border-studio-line transition-colors flex items-center justify-between gap-3 text-left group"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="text-xs font-mono text-studio-muted shrink-0">
                            #{m.id}
                          </span>
                          <span className="text-xs font-bold text-studio-ink group-hover:text-black truncate">
                            {m.title}
                          </span>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border ${m.badge}`}
                          >
                            <span
                              className={`w-1.5 h-1.5 rounded-full ${m.dot}`}
                            />
                            <span>{m.state}</span>
                          </span>
                          <span className="text-[11px] font-mono text-studio-muted shrink-0">
                            {m.time}
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                ) : (
                  /* Real Live Missions from PostgreSQL API */
                  <div className="space-y-1.5">
                    {isLoadingRuns ? (
                      <div className="py-6 text-center text-xs text-studio-muted flex items-center justify-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-studio-ink" />
                        <span>Fetching real mission records...</span>
                      </div>
                    ) : runs.length === 0 ? (
                      <div className="py-6 px-4 text-center border border-dashed border-studio-line rounded-xl text-xs text-studio-muted font-mono">
                        No missions yet
                      </div>
                    ) : (
                      runs.slice(0, 6).map((r) => {
                        const isAwaiting = r.state === "AWAITING_APPROVAL";
                        const isInProgress =
                          r.state === "PLANNING" || r.state === "QUEUED";
                        const isDone = r.state === "PLAN_APPROVED";
                        const badgeStyle = isAwaiting
                          ? "border-amber-300 text-amber-900 bg-amber-50"
                          : isInProgress
                            ? "border-studio-ink text-studio-ink bg-studio-paper"
                            : isDone
                              ? "border-emerald-300 text-emerald-800 bg-emerald-50"
                              : "border-studio-line text-studio-muted bg-studio-paper";

                        const dotStyle = isAwaiting
                          ? "bg-amber-600"
                          : isInProgress
                            ? "bg-studio-paper"
                            : isDone
                              ? "bg-[#2BB864]"
                              : "bg-[#8C887E]";

                        return (
                          <Link
                            key={r.id}
                            to={`/app/projects/${effectiveProjectId}/missions/${r.id}${previewMode ? "?preview=true" : ""}`}
                            className="w-full p-3 rounded-xl hover:bg-studio-paper border border-transparent hover:border-studio-line transition-colors flex items-center justify-between gap-3 text-left group"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <span className="text-xs font-mono text-studio-muted shrink-0">
                                #{r.id.slice(0, 8)}
                              </span>
                              <span className="text-xs font-bold text-studio-ink group-hover:text-black truncate">
                                {r.title || r.request_text.slice(0, 48)}
                              </span>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border ${badgeStyle}`}
                              >
                                <span
                                  className={`w-1.5 h-1.5 rounded-full ${dotStyle}`}
                                />
                                <span>{r.state.replace("_", " ")}</span>
                              </span>
                              <span className="text-[11px] font-mono text-studio-muted shrink-0">
                                {new Date(r.created_at).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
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
              <div className="border border-studio-line bg-white rounded-2xl p-5 space-y-3 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-studio-line">
                  <h3 className="font-serif text-lg font-bold text-studio-ink">
                    Recent Activity
                  </h3>
                  <button
                    type="button"
                    onClick={() => selectTab("activity")}
                    className="text-xs text-studio-ink hover:underline flex items-center gap-1 font-mono font-medium"
                  >
                    <span>View all</span>
                    <span>→</span>
                  </button>
                </div>

                <LiveActivityTimeline showTitle={false} />
              </div>
            </div>

            {/* Right Column (5 cols): Current Mission, Agent Team, Living Office Companion, Quote */}
            <div className="lg:col-span-5 space-y-6">
              {/* Current Mission Card matching Reference 04 Stepped Phase Timeline */}
              <div className="current-mission-sheet border border-studio-line bg-white rounded-2xl p-5 space-y-4 shadow-xs">
                <div className="flex items-center justify-between pb-2 border-b border-studio-line">
                  <h3 className="font-serif text-lg font-bold text-studio-ink">
                    Current Mission
                  </h3>
                  <span className="px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border border-studio-ink text-studio-ink bg-studio-paper">
                    <span className="w-1.5 h-1.5 rounded-full bg-studio-paper" />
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
                      <h4 className="font-bold text-base text-studio-ink">
                        Improve authentication flow
                      </h4>
                      <p className="text-xs text-studio-muted mt-1 leading-relaxed">
                        Simplify the login experience and add social
                        authentication options.
                      </p>
                    </div>

                    {/* Editorial Phase Track */}
                    <div className="py-2 space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-studio-line/60">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-studio-ink">
                            1. Define Work
                          </span>
                        </div>
                        <span className="text-[11px] text-studio-muted">
                          12:14 PM
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 px-2.5 rounded-lg bg-studio-yellow/20 border border-studio-blue">
                        <div className="flex items-center gap-2">
                          <span className="w-2 h-2 rounded-full bg-studio-paper animate-ping shrink-0" />
                          <span className="font-bold text-studio-ink">
                            2. Review Plan
                          </span>
                        </div>
                        <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-studio-paper text-studio-blue">
                          Awaiting Approval
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-studio-line/40 opacity-50">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-studio-muted">
                            3
                          </span>
                          <span className="text-studio-muted">3. Build</span>
                        </div>
                        <span className="text-[11px] text-studio-muted">
                          Pending
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 opacity-40">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-studio-muted">
                            4
                          </span>
                          <span className="text-studio-muted">4. Verify</span>
                        </div>
                        <span className="text-[11px] text-studio-muted">
                          {verificationStatus}
                        </span>
                      </div>
                    </div>

                    {/* Action Controls */}
                    <div className="flex items-center justify-between pt-2 border-t border-studio-line">
                      <div className="flex items-center gap-2">
                        <Link
                          to={`/app/projects/${effectiveProjectId}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`}
                          className="px-3 py-1.5 rounded-lg bg-studio-paper hover:bg-studio-paper text-studio-ink font-bold text-xs flex items-center gap-1.5 shadow-xs"
                        >
                          <FileText className="w-3.5 h-3.5 text-studio-blue" />
                          <span>View plan</span>
                        </Link>
                        <Link
                          to="/app/build"
                          className="px-3 py-1.5 rounded-lg bg-white border border-studio-line hover:bg-studio-surface text-studio-ink font-medium text-xs flex items-center gap-1.5 shadow-xs transition-colors"
                        >
                          <Code className="w-3.5 h-3.5 text-studio-muted" />
                          <span>Build workbench</span>
                        </Link>
                      </div>
                    </div>
                  </>
                ) : activeRun ? (
                  <>
                    <div>
                      <h4 className="font-bold text-base text-studio-ink">
                        {activeRun.title || activeRun.request_text.slice(0, 48)}
                      </h4>
                      <p className="text-xs text-studio-muted mt-1 leading-relaxed">
                        {activeRun.request_text}
                      </p>
                    </div>

                    {/* Editorial Phase Track */}
                    <div className="py-2 space-y-2">
                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-studio-line/60">
                        <div className="flex items-center gap-2">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          <span className="font-semibold text-studio-ink">
                            1. Define Work
                          </span>
                        </div>
                        <span className="text-[11px] text-studio-muted">
                          {new Date(activeRun.created_at).toLocaleTimeString(
                            [],
                            { hour: "2-digit", minute: "2-digit" },
                          )}
                        </span>
                      </div>

                      <div
                        className={`flex items-center justify-between text-xs font-mono py-1.5 px-2.5 rounded-lg ${
                          activeRun.state === "AWAITING_APPROVAL"
                            ? "bg-studio-yellow/20 border border-studio-blue"
                            : "border-b border-studio-line/60"
                        }`}
                      >
                        <div className="flex items-center gap-2">
                          {activeRun.state === "PLAN_APPROVED" ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : (
                            <span className="w-2 h-2 rounded-full bg-studio-paper shrink-0" />
                          )}
                          <span className="font-bold text-studio-ink">
                            2. Review Plan
                          </span>
                        </div>
                        {activeRun.state === "AWAITING_APPROVAL" ? (
                          <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-studio-paper text-studio-blue">
                            Awaiting Approval
                          </span>
                        ) : (
                          <span className="text-[11px] text-studio-muted">
                            {activeRun.state.replace("_", " ")}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 border-b border-studio-line/40 opacity-50">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-studio-muted">
                            3
                          </span>
                          <span className="text-studio-muted">3. Build</span>
                        </div>
                        <span className="text-[11px] text-studio-muted">
                          {buildStatus}
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-xs font-mono py-1.5 opacity-40">
                        <div className="flex items-center gap-2">
                          <span className="w-3.5 h-3.5 rounded-full border border-[#8C887E] text-[9px] flex items-center justify-center text-studio-muted">
                            4
                          </span>
                          <span className="text-studio-muted">4. Verify</span>
                        </div>
                        <span className="text-[11px] text-studio-muted">
                          {verificationStatus}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-2 border-t border-studio-line">
                      <Link
                        to={`/app/projects/${effectiveProjectId}/missions/${activeRun.id}`}
                        className="text-xs font-bold text-studio-ink hover:underline flex items-center gap-1 font-mono"
                      >
                        <span>Open Mission Console</span>
                        <span>→</span>
                      </Link>
                    </div>
                  </>
                ) : (
                  <div className="text-xs text-studio-muted py-6 px-4 text-center border border-dashed border-studio-line rounded-xl font-mono">
                    No mission yet
                  </div>
                )}
              </div>

              {/* Agent Team Roster */}
              <AgentRoster theme="paper" />
              {!previewMode && <ProjectEngineeringTeam projectId={effectiveProjectId} />}

              {/* Agent Inspector if an agent is selected */}
              {selectedAgentId && <AgentDetailsPanel />}

              {/* Dashboard Office Companion Widget */}
              <DashboardOfficeCompanion
                projectId={effectiveProjectId}
                theme="paper"
              />
            </div>
          </div>
        </div>
      )}

      {/* Tab: Missions */}
      {activeTab === "missions" && (
        <div className="subsection-enter mission-index-section">
          <div className="mission-index-sheet">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-studio-line">
              {/* Filter Chips */}
              <div className="mission-filters">
                {[
                  { id: "all", label: "All" },
                  { id: "in_progress", label: "In Progress" },
                  { id: "review", label: "Awaiting Review" },
                  { id: "approved", label: "Plan Approved" },
                ].map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    aria-pressed={missionsFilter === f.id}
                    onClick={() => setMissionsFilter(f.id as any)}
                    className={`px-3 py-1 rounded-lg transition-colors ${
                      missionsFilter === f.id
                        ? "bg-studio-paper text-studio-ink font-bold"
                        : "bg-studio-paper text-studio-muted hover:text-studio-ink border border-studio-line"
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
                    if (missionsFilter === "in_progress")
                      return m.state === "In Progress";
                    if (missionsFilter === "review")
                      return m.state === "Awaiting Review";
                    if (missionsFilter === "approved")
                      return m.state === "Completed";
                    return true;
                  })
                  .map((m) => (
                    <Link
                      key={m.id}
                      to={`/app/projects/${effectiveProjectId}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}${previewMode ? "?preview=true" : ""}`}
                      className="mission-index-row"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-studio-ink font-bold">
                            #{m.id}
                          </span>
                          <span className="text-xs font-bold text-studio-ink group-hover:text-black">
                            {m.title}
                          </span>
                        </div>
                        <div className="text-[11px] text-studio-muted flex items-center gap-2">
                          <span>{m.time}</span>
                        </div>
                      </div>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1.5 border ${m.badge}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${m.dot}`} />
                        <span>{m.state}</span>
                      </span>
                    </Link>
                  ))
              ) : runs.length === 0 ? (
                <div className="py-8 text-center text-xs text-studio-muted">
                  No missions yet
                </div>
              ) : (
                runs
                  .filter((r) => {
                    if (missionsFilter === "all") return true;
                    if (missionsFilter === "in_progress")
                      return r.state === "PLANNING" || r.state === "QUEUED";
                    if (missionsFilter === "review")
                      return r.state === "AWAITING_APPROVAL";
                    if (missionsFilter === "approved")
                      return r.state === "PLAN_APPROVED";
                    return true;
                  })
                  .map((m) => (
                    <Link
                      key={m.id}
                      to={`/app/projects/${effectiveProjectId}/missions/${m.id}${previewMode ? "?preview=true" : ""}`}
                      className="mission-index-row"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-xs text-studio-ink font-bold">
                            #{m.id.slice(0, 8)}
                          </span>
                          <span className="text-xs font-bold text-studio-ink group-hover:text-black">
                            {m.title || m.request_text.slice(0, 48)}
                          </span>
                        </div>
                        <div className="text-[11px] text-studio-muted">
                          Created: {new Date(m.created_at).toLocaleDateString()}{" "}
                          {new Date(m.created_at).toLocaleTimeString([], {
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </div>
                      </div>
                      <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-paper text-studio-ink border border-studio-line">
                        {m.state.replace("_", " ")}
                      </span>
                    </Link>
                  ))
              )}
            </div>
          </div>
          <SubsectionArt kind="planner" />
        </div>
      )}

      {/* Tab: Agents */}
      {activeTab === "agents" && (
        <div className="subsection-enter agents-directory p-6 sm:p-8 space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
            <AgentRoster theme="paper" showTitle={false} />
            {!previewMode && <ProjectEngineeringTeam projectId={effectiveProjectId} />}
            <AgentDetailsPanel showEmpty />
          </div>
        </div>
      )}

      {/* Subsections share the same project state and intentional, distinct layouts. */}
      {activeTab === "activity" && (
        <div className="activity-section subsection-enter">
          <LiveActivityTimeline showTitle={false} searchable />
          <SubsectionArt kind="recorder" />
        </div>
      )}
      {activeTab === "files" &&
        (auth?.enabled && !previewMode ? (
          <RepositoryBrowser
            key={effectiveProjectId}
            projectId={effectiveProjectId}
          />
        ) : (
          <ProjectReferenceIndex />
        ))}
      {activeTab === "team" && auth?.enabled && !previewMode && <ProjectTeamPanel key={effectiveProjectId} projectId={effectiveProjectId} />}
      {activeTab === "settings" && (
        <ProjectSettingsSheet project={currentProject} />
      )}
    </div>
  );
};

import React, { useState, useEffect, useCallback, useRef } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Sun,
  Moon,
  Settings,
  X,
  Volume2,
  VolumeX,
} from "lucide-react";
import {
  OfficeCanvas,
  OfficeEventAdapter,
  DEFAULT_STATION_COORDINATES,
  type OfficeCanvasHandle,
} from "@daftar/office-scene";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { OfficeMiniMap } from "../components/OfficeMiniMap";
import { OfficeEngineeringTeam } from "../components/EngineeringTeam";
import { useOfficeMission } from "../components/useOfficeMission";
import { isTeamMode } from "../api/teamClient";
import { generationDestination } from "../api/providerIdentity";
import { FIXTURE_AGENTS, FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";

type DemoScenario = "idle" | "engineer" | "approval" | "walk";

interface ScenarioEventItem {
  id: string;
  role: "MANAGER" | "PRODUCT_MANAGER" | "ENGINEER" | "REVIEWER";
  title: string;
  description: string;
  time: string;
}

const SCENARIO_EVENTS: Record<DemoScenario, ScenarioEventItem[]> = {
  idle: [
    {
      id: "idle-1",
      role: "MANAGER",
      title: "Manager",
      description: "Initialized project workspace • Roster standing by",
      time: "Just now",
    },
    {
      id: "idle-2",
      role: "PRODUCT_MANAGER",
      title: "Product Manager",
      description: "Ready for mission requirement intake",
      time: "2m ago",
    },
    {
      id: "idle-3",
      role: "ENGINEER",
      title: "Engineer",
      description: "Local development toolchain idle",
      time: "5m ago",
    },
    {
      id: "idle-4",
      role: "REVIEWER",
      title: "Reviewer",
      description: "Verification & diff checklist standby",
      time: "10m ago",
    },
  ],
  engineer: [
    {
      id: "eng-1",
      role: "ENGINEER",
      title: "Engineer",
      description: "Executing test suite assertions (16/16)",
      time: "Just now",
    },
    {
      id: "eng-2",
      role: "PRODUCT_MANAGER",
      title: "Product Manager",
      description: "Synthesized acceptance criteria checklist",
      time: "4m ago",
    },
    {
      id: "eng-3",
      role: "MANAGER",
      title: "Manager",
      description: "Assigned implementation slice to engineer",
      time: "8m ago",
    },
  ],
  approval: [
    {
      id: "app-1",
      role: "MANAGER",
      title: "Manager",
      description: "Proposed mission plan • Awaiting human sign-off",
      time: "Just now",
    },
    {
      id: "app-2",
      role: "PRODUCT_MANAGER",
      title: "Product Manager",
      description: "Task decomposition & milestone scope finalized",
      time: "3m ago",
    },
    {
      id: "app-3",
      role: "MANAGER",
      title: "Manager",
      description: "Commenced architectural synthesis",
      time: "11m ago",
    },
  ],
  walk: [
    {
      id: "walk-1",
      role: "ENGINEER",
      title: "Engineer",
      description: "Traversing waypoint route to workstation",
      time: "Just now",
    },
    {
      id: "walk-2",
      role: "MANAGER",
      title: "Manager",
      description: "Table coordination meeting concluded",
      time: "2m ago",
    },
  ],
};

export const DedicatedOfficePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPopup = searchParams.get("window") === "true" || searchParams.get("popup") === "true";

  const {
    currentProject,
    agents,
    isBackendAvailable,
    previewMode,
    isLoading,
    enablePreviewMode,
    disablePreviewMode,
  } = useProjects();

  const {
    agentsState,
    selectedAgentId,
    selectAgent,
    reducedMotion,
    toggleReducedMotion,
    isApprovalPending,
    setActiveRunId,
    liveRunId,
    setAgentsState,
    cameraState,
    setCameraState,
    events,
    connectionStatus,
  } = useOffice();

  const [activeScenario, setActiveScenario] = useState<DemoScenario>("idle");
  const [showMiniMap, setShowMiniMap] = useState<boolean>(true);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);
  const [isDayLighting, setIsDayLighting] = useState<boolean>(false);
  const [isAudioMuted, setIsAudioMuted] = useState<boolean>(true);
  const [scenarioApproval, setScenarioApproval] = useState<boolean | null>(null);
  const [livePositions, setLivePositions] = useState<Record<string, { x: number; y: number }>>({});

  const canvasRef = useRef<OfficeCanvasHandle | null>(null);

  const effectiveProjectId = projectId || currentProject?.id || "10000000-0000-4000-8000-000000000001";
  const projectName = currentProject?.name || "Office";

  const enabledRoleCount = Object.values(agentsState).filter(
    (a) => a.status !== "NOT_ACTIVATED"
  ).length;

  const activeAgentCount = Object.values(agentsState).filter(
    (a) => a.status === "ACTIVE"
  ).length;

  const waitingApprovalCount = Object.values(agentsState).filter(
    (a) => a.status === "WAITING_FOR_APPROVAL"
  ).length;

  const isConnected = !previewMode && isBackendAvailable && connectionStatus === "connected";
  const isConnecting = !previewMode && (isLoading || (isBackendAvailable &&
    (connectionStatus === "connecting" || connectionStatus === "reconnecting")));
  const statusLabel = previewMode
    ? `Sample Preview (4 agents)`
    : isConnecting ? "Connecting…"
    : isConnected
    ? `API Connected • ${activeAgentCount} active${
        waitingApprovalCount > 0 ? `, ${waitingApprovalCount} waiting approval` : ""
      } (${enabledRoleCount} role${enabledRoleCount === 1 ? "" : "s"} enabled)`
    : `API Offline (0 active)`;

  const dotColor = previewMode
    ? "bg-amber-400"
    : isConnecting ? "bg-amber-400"
    : isConnected
    ? "bg-emerald-400"
    : "bg-zinc-500";

  // Deterministic immutable demo scenario handlers
  const handleScenarioReset = useCallback(() => {
    enablePreviewMode();
    setActiveScenario("idle");
    setScenarioApproval(false);

    setAgentsState(() => {
      const base = OfficeEventAdapter.reconcileFromSnapshot(FIXTURE_AGENTS, FIXTURE_RUN_SNAPSHOT);
      const cloned: typeof base = {};
      for (const [id, agent] of Object.entries(base)) {
        cloned[id] = {
          ...agent,
          status: "IDLE",
          currentActivity: "standby",
          bubbleText: null,
          bubbleType: null,
          targetPosition: { ...DEFAULT_STATION_COORDINATES[agent.role].home },
        };
      }
      return cloned;
    });
  }, [enablePreviewMode, setAgentsState]);

  const handleScenarioActiveEngineer = useCallback(() => {
    enablePreviewMode();
    setActiveScenario("engineer");
    setScenarioApproval(false);

    setAgentsState((prev) => {
      const next = structuredClone(prev);
      const eng = Object.values(next).find((a) => a.role === "ENGINEER");
      if (eng) {
        eng.status = "ACTIVE";
        eng.currentActivity = "writing_tests";
        eng.bubbleText = "Writing test suite & assertions...";
        eng.bubbleType = "working";
        eng.targetPosition = { x: 645, y: 290 };
      }
      return next;
    });
  }, [enablePreviewMode, setAgentsState]);

  const handleScenarioManagerApproval = useCallback(() => {
    enablePreviewMode();
    setActiveScenario("approval");
    setScenarioApproval(true);

    setAgentsState((prev) => {
      const next = structuredClone(prev);
      const mgr = Object.values(next).find((a) => a.role === "MANAGER");
      if (mgr) {
        mgr.status = "WAITING_FOR_APPROVAL";
        mgr.currentActivity = "awaiting_approval";
        mgr.bubbleText = "Plan proposed • Waiting for approval";
        mgr.bubbleType = "waiting";
        mgr.targetPosition = { x: 495, y: 110 };
      }
      return next;
    });
  }, [enablePreviewMode, setAgentsState]);

  const handleScenarioWalk = useCallback(() => {
    enablePreviewMode();
    setActiveScenario("walk");
    setScenarioApproval(false);

    setAgentsState((prev) => {
      const next = structuredClone(prev);
      const eng = Object.values(next).find((a) => a.role === "ENGINEER");
      if (eng) {
        const atTable = Math.abs(eng.targetPosition.x - 645) < 15;
        eng.targetPosition = atTable ? { x: 740, y: 460 } : { x: 645, y: 290 };
        eng.bubbleText = atTable ? "Walking to workstation..." : "Returning to table...";
        eng.bubbleType = "info";
      }
      return next;
    });
  }, [enablePreviewMode, setAgentsState]);

  const handleReturnToLive = useCallback(() => {
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete("preview");
        next.delete("scenario");
        return next;
      },
      { replace: true }
    );
    disablePreviewMode();
    setScenarioApproval(null);
  }, [setSearchParams, disablePreviewMode]);

  useOfficeMission(projectId || currentProject?.id, searchParams.get("runId"), previewMode ? null : liveRunId, setActiveRunId);

  // URL fixture scenarios are explicitly separate from live worker state.
  useEffect(() => {
    if (searchParams.get("preview") === "true") {
      if (!previewMode) enablePreviewMode();
      const scenario = searchParams.get("scenario");
      if (scenario === "engineer") {
        handleScenarioActiveEngineer();
      } else if (scenario === "approval") {
        handleScenarioManagerApproval();
      } else if (scenario === "walk") {
        handleScenarioWalk();
      } else if (scenario === "idle" || !scenario) {
        handleScenarioReset();
      }
    }
  }, [searchParams, projectId, currentProject, setActiveRunId, enablePreviewMode, handleScenarioActiveEngineer, handleScenarioManagerApproval, handleScenarioWalk, handleScenarioReset]);

  const openOfficeInNewWindow = () => {
    const url = `/app/projects/${effectiveProjectId}/office?window=true${previewMode ? "&preview=true" : ""}`;
    const popup = window.open(
      url,
      `daftar_office_${effectiveProjectId}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank");
    }
  };

  const selectedAgent = selectedAgentId ? agentsState[selectedAgentId] : null;

  return (
    <div className="office-workspace relative w-full h-screen min-h-screen flex flex-col bg-studio-paper overflow-hidden font-sans select-none text-studio-ink">
      {/* Sample Preview Mode Banner with Validated Deterministic Scenarios */}
      {previewMode && (
        <div className="bg-studio-yellow text-studio-muted text-xs font-mono font-bold py-1.5 px-4 text-center border-b-2 border-black flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 font-black uppercase tracking-wider">
              Sample preview mode
            </span>
            <button
              type="button"
              onClick={handleReturnToLive}
              aria-label="Return to Authoritative Live Backend" className="underline hover:text-black/80 font-bold text-[11px] ml-2"
            >
              Exit preview
            </button>
          </div>
          <div className="flex items-center gap-1 text-[11px]">
            <span className="font-bold uppercase tracking-wider text-black/70 mr-1.5">
              Scenarios:
            </span>
            <button
              type="button"
              onClick={handleScenarioReset}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "idle"
                  ? "bg-studio-paper text-studio-blue"
                  : "bg-studio-surface text-studio-ink hover:bg-studio-paper"
              }`}
              title="Four idle seated agents with clean transparent portraits"
            >
              Idle
            </button>
            <button
              type="button"
              onClick={handleScenarioActiveEngineer}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "engineer"
                  ? "bg-studio-paper text-[#38bdf8]"
                  : "bg-studio-surface text-studio-ink hover:bg-studio-paper"
              }`}
              title="Activate Engineer typing animation with keystroke illumination"
            >
              Engineer
            </button>
            <button
              type="button"
              onClick={handleScenarioManagerApproval}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "approval"
                  ? "bg-studio-paper text-[#f59e0b]"
                  : "bg-studio-surface text-studio-ink hover:bg-studio-paper"
              }`}
              title="Manager awaits approval in lounge with non-overlapping banner"
            >
              Approval
            </button>
            <button
              type="button"
              onClick={handleScenarioWalk}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "walk"
                  ? "bg-studio-paper text-studio-blue"
                  : "bg-studio-surface text-studio-ink hover:bg-studio-paper"
              }`}
              title="Demonstrate collision-free walking route between Table and Bench"
            >
              Walk
            </button>
          </div>
        </div>
      )}

      {/* Top Header matching Reference 03 */}
      <header className="office-header min-h-16 border-b border-studio-line bg-studio-paper/95 backdrop-blur-md px-5 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center gap-4">
          {!isPopup && (
            <Link
              to={previewMode ? `/app/projects/${effectiveProjectId}?preview=true` : `/app/projects/${effectiveProjectId}`}
              className="p-1.5 rounded-lg bg-studio-paper hover:bg-studio-paper text-studio-ink border border-studio-line text-xs flex items-center gap-1.5 transition-colors"
              title="Return to Dashboard"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="font-bold text-xs">Dashboard</span>
            </Link>
          )}

          {/* Logo & status badge matching Reference 03 */}
          <div className="flex items-center gap-3">
            <span className="office-wordmark font-serif text-2xl font-bold text-studio-ink tracking-tight">
              daftar<span>.</span>
            </span>

            <span className="px-2.5 py-0.5 rounded-full bg-studio-paper border border-studio-line text-[11px] font-semibold text-studio-ink flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${dotColor}`} />
              <span>{statusLabel}</span>
            </span>

            <div className="hidden md:flex items-center gap-1.5 text-xs text-studio-muted">
              <span>Office</span>
              <span>&gt;</span>
              <span className="text-studio-ink font-medium">{projectName}</span>
            </div>
          </div>
        </div>

        {/* Right HUD Controls matching Reference 03 */}
        <div className="flex items-center gap-2.5">
          {/* Functional Day/Night Ambient Lighting Toggle */}
          <button
            type="button"
            onClick={() => setIsDayLighting((prev) => !prev)}
            className={`w-8 h-8 rounded-lg border flex items-center justify-center transition-colors ${
              isDayLighting
                ? "bg-amber-500/20 text-amber-700 border-amber-500/40"
                : "bg-studio-paper text-studio-muted hover:text-studio-ink border-studio-line"
            }`}
            title={isDayLighting ? "Day Lighting (Active)" : "Switch to Ambient Lighting"}
          >
            {isDayLighting ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Audio Mute Toggle */}
          <button
            type="button"
            onClick={() => setIsAudioMuted((prev) => !prev)}
            className="w-8 h-8 rounded-lg bg-studio-paper hover:bg-studio-paper border border-studio-line flex items-center justify-center text-studio-muted hover:text-studio-ink transition-colors"
            title={isAudioMuted ? "Unmute Ambient Office FX" : "Mute Sound"}
          >
            {isAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Quick Settings Dialog Toggle */}
          <button
            type="button"
            onClick={() => setShowSettingsModal((prev) => !prev)}
            className="w-8 h-8 rounded-lg bg-studio-paper hover:bg-studio-paper border border-studio-line flex items-center justify-center text-studio-muted hover:text-studio-ink transition-colors"
            title="Office Scene Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          {!isPopup && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="office-popout studio-button button-yellow"
              title="Open in new window"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Open in new window</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Body: Pixel Canvas on Left, Docked HUD on Right */}
      <div className="office-body relative flex-1 w-full min-h-0 flex overflow-hidden">
        {/* Living Pixel Art Canvas Surface */}
        <div className="office-stage relative flex-1 h-full overflow-hidden bg-studio-paper">
          {/* Offline notice when backend is disconnected and not in preview mode */}
          {!previewMode && !isBackendAvailable && !isLoading && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20 bg-studio-paper/95 border border-studio-line p-4 rounded-xl shadow-2xl max-w-sm text-center backdrop-blur-md">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-700 font-bold mb-1">
                Backend offline
              </div>
              <p className="text-xs text-studio-muted mb-3">

              </p>
              <button
                type="button"
                onClick={enablePreviewMode}
                className="btn-neo bg-studio-yellow text-studio-muted text-xs px-3.5 py-1.5 font-bold uppercase rounded-md mx-auto block"
              >
                Explore sample office
              </button>
            </div>
          )}

          <OfficeCanvas
            ref={canvasRef}
            agents={agentsState}
            selectedAgentId={selectedAgentId}
            onSelectAgent={selectAgent}
            onCameraChange={setCameraState}
            onAgentPositionsChange={setLivePositions}
            reducedMotion={reducedMotion}
            isApprovalPending={scenarioApproval !== null ? scenarioApproval : isApprovalPending}
            className="w-full h-full"
          />

          {selectedAgent && <button type="button" onClick={() => selectAgent(null)} className="office-clear studio-button absolute bottom-4 left-4 z-20">Clear selection <X size={14} /></button>}
        </div>

        {/* Docked Right HUD Sidebar matching Reference 03 */}
        <aside className="office-inspector w-80 h-full bg-studio-paper border-l border-studio-line flex flex-col justify-between shrink-0 overflow-y-auto z-20 p-4 space-y-4">
          <div className="space-y-4">
            {/* Header: Office Project Name */}
            <div className="flex items-center justify-between pb-2 border-b border-studio-line">
              <div>
                <h3 className="font-bold text-sm text-studio-ink">Office</h3>
                <div className="text-[11px] text-studio-muted font-mono">{projectName}</div>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-studio-paper border border-studio-line text-studio-blue">
                {previewMode
                  ? "4 AGENTS"
                  : `${activeAgentCount} ACTIVE • ${
                      waitingApprovalCount > 0 ? `${waitingApprovalCount} WAITING • ` : ""
                    }${enabledRoleCount} ROLES`}
              </span>
            </div>

            {/* Selected Agent Inspector Panel if an agent is selected */}
            {selectedAgent && (
              <div className="border border-studio-blue/60 bg-studio-paper p-3 rounded-lg space-y-2 relative shadow-lg">
                <button
                  type="button"
                  onClick={() => selectAgent(null)}
                  className="absolute top-2 right-2 text-studio-muted hover:text-studio-ink p-0.5"
                  title="Deselect Agent"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-studio-paper border border-studio-line flex items-center justify-center p-0.5 shrink-0">
                    <AgentPixelAvatar role={selectedAgent.role} variant="face" size={32} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-studio-ink truncate">
                      {selectedAgent.displayName}
                    </div>
                    <div className="text-[10px] text-studio-blue font-mono">
                      {selectedAgent.role}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-studio-ink bg-studio-paper p-2 rounded border border-studio-line space-y-1">
                  <div className="flex justify-between">
                    <span className="text-studio-muted">Status:</span>
                    <span className="font-bold text-studio-ink font-mono">{selectedAgent.status}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-studio-muted">Station:</span>
                    <span className="text-studio-ink truncate max-w-[130px] text-right font-mono">
                      {selectedAgent.stationName}
                    </span>
                  </div>
                  {selectedAgent.bubbleText && (
                    <div className="pt-1 border-t border-studio-line text-[10px] text-amber-700">
                      "{selectedAgent.bubbleText}"
                    </div>
                  )}
                  {selectedAgent.model && <div className="text-xs text-studio-ink">
                    {generationDestination(selectedAgent.providerId)} · {selectedAgent.model}
                  </div>}
                  {(selectedAgent.activeRunId || selectedAgent.lastEvent?.run_id) && (
                    <Link
                      to={`/app/projects/${effectiveProjectId}/missions/${selectedAgent.activeRunId || selectedAgent.lastEvent?.run_id}`}
                      className="studio-button inline-flex mt-2"
                    >Open mission <ExternalLink size={12} /></Link>
                  )}
                </div>
              </div>
            )}

            {/* Agent Roster List matching Reference 03 with transparent avatars */}
            <div className="space-y-1.5">
              {agents.map((agent) => {
                const liveState = agentsState[agent.id];
                const isSelected = selectedAgentId === agent.id;

                const currentActivity = previewMode
                  ? activeScenario === "engineer" && agent.role === "ENGINEER"
                    ? "Writing test suite & assertions..."
                    : activeScenario === "approval" && agent.role === "MANAGER"
                    ? "Waiting for human sign-off"
                    : activeScenario === "walk" && agent.role === "ENGINEER"
                    ? "Walking to workstation..."
                    : "Standby (Seated Idle)"
                  : isConnected
                  ? liveState?.currentActivity
                    || (liveState?.status === "ACTIVE"
                    ? "Working"
                    : liveState?.status === "WAITING_FOR_APPROVAL"
                    ? "Awaiting review"
                    : liveState?.status === "NOT_ACTIVATED"
                    ? "Not activated"
                    : liveState?.status === "ERROR" ? "Needs attention" : "Idle")
                  : isConnecting ? "Connecting…" : "Connection lost";

                let statusDot = "bg-zinc-500";
                if (previewMode) {
                  if (activeScenario === "engineer" && agent.role === "ENGINEER") {
                    statusDot = "bg-[#38bdf8]";
                  } else if (activeScenario === "approval" && agent.role === "MANAGER") {
                    statusDot = "bg-[#f59e0b]";
                  } else {
                    statusDot = "bg-emerald-400";
                  }
                } else if (isBackendAvailable) {
                  if (liveState?.status === "ACTIVE") {
                    statusDot = "bg-[#38bdf8]";
                  } else if (liveState?.status === "WAITING_FOR_APPROVAL") {
                    statusDot = "bg-[#f59e0b]";
                  } else if (liveState?.status === "IDLE") {
                    statusDot = "bg-zinc-400";
                  } else {
                    statusDot = "bg-zinc-600";
                  }
                }

                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => selectAgent(agent.id)}
                    className={`w-full p-2 rounded-lg text-left transition-colors flex items-center gap-3 border ${
                      isSelected
                        ? "bg-studio-paper border-studio-blue text-studio-ink shadow-sm"
                        : "bg-studio-paper hover:bg-studio-paper border-studio-line text-studio-ink"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} />

                    <div className="w-8 h-8 rounded-lg bg-studio-paper border border-studio-line flex items-center justify-center p-0.5 shrink-0">
                      <AgentPixelAvatar role={agent.role} variant="face" size={24} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-studio-ink truncate">
                        {liveState?.displayName || agent.display_name}
                      </div>

                      <div className="text-[10px] text-studio-ink truncate font-mono">
                        {currentActivity}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Activity Feed strictly matching current active scenario */}
            {!previewMode && isTeamMode() && <OfficeEngineeringTeam projectId={effectiveProjectId} />}
            <div className="pt-2 border-t border-studio-line space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-studio-ink">Live Activity</h4>
                <span className="text-[11px] text-studio-blue font-mono">
                  {previewMode ? "Sample" : ""}
                </span>
              </div>

              {previewMode ? (
                <div className="space-y-2">
                  {SCENARIO_EVENTS[activeScenario].map((evt) => (
                    <div key={evt.id} className="flex items-center gap-2.5 text-xs">
                      <div className="w-6 h-6 rounded bg-studio-paper border border-studio-line flex items-center justify-center p-0.5 shrink-0">
                        <AgentPixelAvatar role={evt.role} variant="face" size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-studio-ink text-[11px] truncate">
                          {evt.title}
                        </div>
                        <div className="text-[10px] text-studio-muted truncate">
                          {evt.description}
                        </div>
                      </div>
                      <span className="text-[10px] text-studio-muted shrink-0 font-mono">
                        {evt.time}
                      </span>
                    </div>
                  ))}
                </div>
              ) : events.length > 0 ? (
                <div className="space-y-2">
                  {events.slice(-4).reverse().map((evt) => (
                    <div key={`${evt.run_id}:${evt.run_seq}`} className="flex items-center gap-2.5 text-xs">
                      <div className="w-6 h-6 rounded bg-studio-paper border border-studio-line flex items-center justify-center p-0.5 shrink-0">
                        <AgentPixelAvatar role={evt.payload?.role || (evt.type.startsWith("build.") ? "ENGINEER" : evt.type.startsWith("verification.") ? "REVIEWER" : "MANAGER")} variant="face" size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="text-studio-ink text-[11px]" title={evt.payload.message || evt.type}>
                          {evt.payload.message || evt.type.replace(/[._]/g, " ")}
                        </div>
                      </div>
                      <span className="text-[10px] text-studio-muted shrink-0 font-mono">
                        {new Date(evt.occurred_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-studio-muted bg-studio-paper/50 border border-studio-line rounded-lg">
                  {isConnecting ? <span>Connecting…</span> : isBackendAvailable ? (
                    <span>No activity yet.</span>
                  ) : (
                    <span>No activity while offline.</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Dynamic Interactive Mini-Map */}
          {showMiniMap && (
            <div className="pt-2">
              <OfficeMiniMap
                onClose={() => setShowMiniMap(false)}
                cameraState={cameraState}
                livePositions={livePositions}
                onNavigateCamera={(wx, wy) => {
                  if (canvasRef.current?.setCameraPosition) {
                    canvasRef.current.setCameraPosition(wx, wy);
                  }
                }}
              />
            </div>
          )}
        </aside>
      </div>

      {/* Settings Modal Dialog */}
      {showSettingsModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-studio-paper border border-studio-line rounded-xl p-5 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-studio-line pb-3">
              <h3 className="font-bold text-sm text-studio-ink flex items-center gap-2">
                <Settings className="w-4 h-4 text-studio-blue" />
                Office Preferences
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="text-studio-muted hover:text-studio-ink"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between">
                <span>Reduced Motion</span>
                <button
                  type="button"
                  onClick={toggleReducedMotion}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold ${
                    reducedMotion ? "bg-studio-yellow text-black" : "bg-studio-paper text-studio-muted"
                  }`}
                >
                  {reducedMotion ? "ENABLED" : "DISABLED"}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span>Mini-Map Display</span>
                <button
                  type="button"
                  onClick={() => setShowMiniMap((prev) => !prev)}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold ${
                    showMiniMap ? "bg-studio-yellow text-black" : "bg-studio-paper text-studio-muted"
                  }`}
                >
                  {showMiniMap ? "VISIBLE" : "HIDDEN"}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span>Ambient Lighting</span>
                <button
                  type="button"
                  onClick={() => setIsDayLighting((prev) => !prev)}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold ${
                    isDayLighting ? "bg-amber-400 text-black" : "bg-studio-paper text-studio-muted"
                  }`}
                >
                  {isDayLighting ? "DAY" : "NIGHT"}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-studio-line flex justify-end">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-1.5 rounded-lg bg-studio-yellow text-black font-bold text-xs uppercase"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

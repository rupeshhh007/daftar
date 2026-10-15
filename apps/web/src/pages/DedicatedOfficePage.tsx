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
  Sparkles,
} from "lucide-react";
import {
  OfficeCanvas,
  OfficeEventAdapter,
  DEFAULT_STATION_COORDINATES,
  type OfficeCanvasHandle,
} from "@daftar/office-scene";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { OfficeMiniMap } from "../components/OfficeMiniMap";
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
    setAgentsState,
    cameraState,
    setCameraState,
    events,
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
  const projectName = currentProject?.name || "personal-os";

  const enabledRoleCount = Object.values(agentsState).filter(
    (a) => a.status !== "NOT_ACTIVATED"
  ).length;

  const activeAgentCount = Object.values(agentsState).filter(
    (a) => a.status === "ACTIVE"
  ).length;

  const waitingApprovalCount = Object.values(agentsState).filter(
    (a) => a.status === "WAITING_FOR_APPROVAL"
  ).length;

  const isConnected = !previewMode && isBackendAvailable;
  const statusLabel = previewMode
    ? `Sample Preview (4 agents)`
    : isConnected
    ? `API Connected • ${activeAgentCount} active${
        waitingApprovalCount > 0 ? `, ${waitingApprovalCount} waiting approval` : ""
      } (${enabledRoleCount} role${enabledRoleCount === 1 ? "" : "s"} enabled)`
    : `API Offline (0 active)`;

  const dotColor = previewMode
    ? "bg-amber-400"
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

  // URL scenario activation & cross-window parameter sync
  useEffect(() => {
    const urlRunId = searchParams.get("runId");
    const pId = projectId || currentProject?.id;
    const storedRunId = pId ? localStorage.getItem(`daftar_active_run_${pId}`) : null;
    const effectiveRunId = urlRunId || storedRunId;

    if (effectiveRunId) {
      setActiveRunId(effectiveRunId);
    }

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

  const selectedAgent = selectedAgentId ? agentsState[selectedAgentId] : null;

  return (
    <div className="relative w-full h-screen min-h-screen flex flex-col bg-[#08080f] overflow-hidden font-sans select-none text-[#edebe6]">
      {/* Sample Preview Mode Banner with Validated Deterministic Scenarios */}
      {previewMode && (
        <div className="bg-[#d2f832] text-[#08080f] text-xs font-mono font-bold py-1.5 px-4 text-center border-b-2 border-black flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 font-black uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              SAMPLE PREVIEW MODE — DETERMINISTIC SCENARIO VERIFICATION
            </span>
            <button
              type="button"
              onClick={handleReturnToLive}
              className="underline hover:text-black/80 font-bold text-[11px] ml-2"
            >
              [Return to Authoritative Live Backend]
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
                  ? "bg-black text-[#d2f832]"
                  : "bg-black/80 text-white hover:bg-black"
              }`}
              title="Four idle seated agents with clean transparent portraits"
            >
              4 Seated Idle
            </button>
            <button
              type="button"
              onClick={handleScenarioActiveEngineer}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "engineer"
                  ? "bg-black text-[#38bdf8]"
                  : "bg-black/80 text-white hover:bg-black"
              }`}
              title="Activate Engineer typing animation with keystroke illumination"
            >
              Active Engineer
            </button>
            <button
              type="button"
              onClick={handleScenarioManagerApproval}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "approval"
                  ? "bg-black text-[#f59e0b]"
                  : "bg-black/80 text-white hover:bg-black"
              }`}
              title="Manager awaits approval in lounge with non-overlapping banner"
            >
              Manager Approval
            </button>
            <button
              type="button"
              onClick={handleScenarioWalk}
              className={`px-2.5 py-0.5 rounded font-mono font-bold transition-colors ${
                activeScenario === "walk"
                  ? "bg-black text-[#d2f832]"
                  : "bg-black/80 text-white hover:bg-black"
              }`}
              title="Demonstrate collision-free walking route between Table and Bench"
            >
              Walk: Bench ↔ Table
            </button>
          </div>
        </div>
      )}

      {/* Top Header matching Reference 03 */}
      <header className="h-14 border-b border-[#1e2333] bg-[#0c0e14]/95 backdrop-blur-md px-5 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center gap-4">
          {!isPopup && (
            <Link
              to={previewMode ? `/app/projects/${effectiveProjectId}?preview=true` : `/app/projects/${effectiveProjectId}`}
              className="p-1.5 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] text-[#edebe6] border border-[#222738] text-xs flex items-center gap-1.5 transition-colors"
              title="Return to Dashboard"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="font-bold text-xs">Dashboard</span>
            </Link>
          )}

          {/* Logo & status badge matching Reference 03 */}
          <div className="flex items-center gap-3">
            <span className="font-sans text-xl font-black text-white tracking-tight">
              daftar<span className="text-[#d2f832]">.live</span>
            </span>

            <span className="px-2.5 py-0.5 rounded-full bg-[#141a24] border border-[#223042] text-[11px] font-semibold text-[#edebe6] flex items-center gap-1.5">
              <span className={`w-2 h-2 rounded-full ${dotColor}`} />
              <span>{statusLabel}</span>
            </span>

            <div className="hidden md:flex items-center gap-1.5 text-xs text-[#8d93a5]">
              <span>Office</span>
              <span>&gt;</span>
              <span className="text-white font-medium">{projectName}</span>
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
                ? "bg-amber-500/20 text-amber-300 border-amber-500/40"
                : "bg-[#141722] text-[#8d93a5] hover:text-white border-[#222738]"
            }`}
            title={isDayLighting ? "Day Lighting (Active)" : "Switch to Ambient Lighting"}
          >
            {isDayLighting ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>

          {/* Audio Mute Toggle */}
          <button
            type="button"
            onClick={() => setIsAudioMuted((prev) => !prev)}
            className="w-8 h-8 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] border border-[#222738] flex items-center justify-center text-[#8d93a5] hover:text-white transition-colors"
            title={isAudioMuted ? "Unmute Ambient Office FX" : "Mute Sound"}
          >
            {isAudioMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>

          {/* Quick Settings Dialog Toggle */}
          <button
            type="button"
            onClick={() => setShowSettingsModal((prev) => !prev)}
            className="w-8 h-8 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] border border-[#222738] flex items-center justify-center text-[#8d93a5] hover:text-white transition-colors"
            title="Office Scene Settings"
          >
            <Settings className="w-4 h-4" />
          </button>

          {!isPopup && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="btn-neo bg-[#d2f832] text-[#0c0e14] text-xs px-3.5 py-1.5 uppercase font-bold tracking-wider rounded-lg flex items-center gap-1.5"
              title="Open separate live pixel simulation window"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>POPOUT</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Body: Pixel Canvas on Left, Docked HUD on Right */}
      <div className="relative flex-1 w-full h-full flex overflow-hidden">
        {/* Living Pixel Art Canvas Surface */}
        <div className="relative flex-1 h-full overflow-hidden bg-[#08080f]">
          {/* Offline notice when backend is disconnected and not in preview mode */}
          {!previewMode && !isBackendAvailable && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20 bg-[#12151e]/95 border border-[#3b2d18] p-4 rounded-xl shadow-2xl max-w-sm text-center backdrop-blur-md">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold mb-1">
                LOCAL BACKEND OFFLINE (:8000)
              </div>
              <p className="text-xs text-[#8d93a5] mb-3">
                API server disconnected. Displaying truthful deterministic standby roster.
              </p>
              <button
                type="button"
                onClick={enablePreviewMode}
                className="btn-neo bg-[#d2f832] text-[#0c0e14] text-xs px-3.5 py-1.5 font-bold uppercase rounded-md mx-auto block"
              >
                Launch Validated Preview Scenarios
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

          {/* Bottom-left controls tip */}
          <div className="absolute bottom-3 left-4 z-20 flex items-center gap-3 text-[11px] font-mono text-[#8d93a5] bg-[#0c0e14]/85 px-3 py-1.5 rounded-lg border border-[#1e2333] backdrop-blur-sm shadow-md">
            <span>Drag to pan</span>
            <span>•</span>
            <span>Scroll to zoom</span>
            <span>•</span>
            <span>Click agent to inspect</span>
            {selectedAgent && (
              <>
                <span>•</span>
                <button
                  type="button"
                  onClick={() => selectAgent(null)}
                  className="text-amber-400 hover:underline font-bold"
                >
                  Clear Selection
                </button>
              </>
            )}
          </div>
        </div>

        {/* Docked Right HUD Sidebar matching Reference 03 */}
        <aside className="w-80 h-full bg-[#0c0e14] border-l border-[#1e2333] flex flex-col justify-between shrink-0 overflow-y-auto z-20 p-4 space-y-4">
          <div className="space-y-4">
            {/* Header: Office Project Name */}
            <div className="flex items-center justify-between pb-2 border-b border-[#1e2333]">
              <div>
                <h3 className="font-bold text-sm text-white">Office</h3>
                <div className="text-[11px] text-[#8d93a5] font-mono">{projectName}</div>
              </div>
              <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-[#141722] border border-[#222738] text-[#d2f832]">
                {previewMode
                  ? "4 AGENTS"
                  : `${activeAgentCount} ACTIVE • ${
                      waitingApprovalCount > 0 ? `${waitingApprovalCount} WAITING • ` : ""
                    }${enabledRoleCount} ROLES`}
              </span>
            </div>

            {/* Selected Agent Inspector Panel if an agent is selected */}
            {selectedAgent && (
              <div className="border border-[#d2f832]/60 bg-[#141824] p-3 rounded-lg space-y-2 relative shadow-lg">
                <button
                  type="button"
                  onClick={() => selectAgent(null)}
                  className="absolute top-2 right-2 text-[#8d93a5] hover:text-white p-0.5"
                  title="Deselect Agent"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#1a1f2e] border border-[#2b354d] flex items-center justify-center p-0.5 shrink-0">
                    <AgentPixelAvatar role={selectedAgent.role} variant="face" size={32} />
                  </div>
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-white truncate">
                      {selectedAgent.displayName}
                    </div>
                    <div className="text-[10px] text-[#d2f832] font-mono">
                      {selectedAgent.role}
                    </div>
                  </div>
                </div>
                <div className="text-[11px] text-[#a1a1aa] bg-[#0c0e14] p-2 rounded border border-[#1e2333] space-y-1">
                  <div className="flex justify-between">
                    <span className="text-[#8d93a5]">Status:</span>
                    <span className="font-bold text-white font-mono">{selectedAgent.status}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-[#8d93a5]">Station:</span>
                    <span className="text-white truncate max-w-[130px] text-right font-mono">
                      {selectedAgent.stationName}
                    </span>
                  </div>
                  {selectedAgent.bubbleText && (
                    <div className="pt-1 border-t border-[#1e2333] text-[10px] text-amber-300">
                      "{selectedAgent.bubbleText}"
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Agent Roster List matching Reference 03 with transparent avatars */}
            <div className="space-y-1.5">
              {agents.map((agent) => {
                const liveState = agentsState[agent.id];
                const isSelected = selectedAgentId === agent.id;
                const isWorking = liveState?.status === "ACTIVE";

                const desc =
                  agent.role === "MANAGER"
                    ? "Planning and coordination"
                    : agent.role === "PRODUCT_MANAGER"
                    ? "Requirements and research"
                    : agent.role === "ENGINEER"
                    ? "Implementation"
                    : "Code review and quality";

                const currentActivity = previewMode
                  ? activeScenario === "engineer" && agent.role === "ENGINEER"
                    ? "Writing test suite & assertions..."
                    : activeScenario === "approval" && agent.role === "MANAGER"
                    ? "Waiting for human sign-off"
                    : activeScenario === "walk" && agent.role === "ENGINEER"
                    ? "Walking to workstation..."
                    : "Standby (Seated Idle)"
                  : isBackendAvailable
                  ? isWorking
                    ? "Executing active task"
                    : liveState?.status === "WAITING_FOR_APPROVAL"
                    ? "Awaiting approval"
                    : liveState?.status === "NOT_ACTIVATED"
                    ? "Not activated"
                    : "Standby (Idle)"
                  : "Standby (Offline)";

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
                        ? "bg-[#181d2c] border-[#d2f832] text-white shadow-sm"
                        : "bg-[#0e1017] hover:bg-[#141722] border-[#1e2333] text-[#edebe6]"
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${statusDot}`} />

                    <div className="w-8 h-8 rounded-lg bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                      <AgentPixelAvatar role={agent.role} variant="face" size={24} />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-white truncate">
                        {agent.display_name}
                      </div>
                      <div className="text-[10px] text-[#8d93a5] truncate">
                        {desc}
                      </div>
                      <div className="text-[10px] text-[#a1a1aa] truncate font-mono">
                        {currentActivity}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Activity Feed strictly matching current active scenario */}
            <div className="pt-2 border-t border-[#1e2333] space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-white">Live Activity</h4>
                <span className="text-[11px] text-[#d2f832] font-mono">
                  {previewMode ? "Sample Stream" : "Authoritative Stream"}
                </span>
              </div>

              {previewMode ? (
                <div className="space-y-2">
                  {SCENARIO_EVENTS[activeScenario].map((evt) => (
                    <div key={evt.id} className="flex items-center gap-2.5 text-xs">
                      <div className="w-6 h-6 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                        <AgentPixelAvatar role={evt.role} variant="face" size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#edebe6] text-[11px] truncate">
                          {evt.title}
                        </div>
                        <div className="text-[10px] text-[#8d93a5] truncate">
                          {evt.description}
                        </div>
                      </div>
                      <span className="text-[10px] text-[#5a627a] shrink-0 font-mono">
                        {evt.time}
                      </span>
                    </div>
                  ))}
                </div>
              ) : events.length > 0 ? (
                <div className="space-y-2">
                  {events.slice(-4).reverse().map((evt) => (
                    <div key={`${evt.run_id}:${evt.run_seq}`} className="flex items-center gap-2.5 text-xs">
                      <div className="w-6 h-6 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                        <AgentPixelAvatar role={evt.payload?.role || "MANAGER"} variant="face" size={18} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="font-bold text-[#edebe6] text-[11px] truncate font-mono">
                          {evt.type}
                        </div>
                        <div className="text-[10px] text-[#8d93a5] truncate">
                          Seq #{evt.run_seq}
                        </div>
                      </div>
                      <span className="text-[10px] text-[#5a627a] shrink-0 font-mono">
                        {new Date(evt.occurred_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-[#8d93a5] bg-[#141722]/50 border border-[#1e2333] rounded-lg">
                  {isBackendAvailable ? (
                    <span>Real-time SSE events will stream here when a mission is running.</span>
                  ) : (
                    <span>Local backend standby. No active agent events recorded.</span>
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
          <div className="bg-[#12151e] border border-[#2a2a35] rounded-xl p-5 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#222738] pb-3">
              <h3 className="font-bold text-sm text-white flex items-center gap-2">
                <Settings className="w-4 h-4 text-[#d2f832]" />
                Office Preferences
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="text-[#8d93a5] hover:text-white"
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
                    reducedMotion ? "bg-[#d2f832] text-black" : "bg-[#1e2333] text-[#8d93a5]"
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
                    showMiniMap ? "bg-[#d2f832] text-black" : "bg-[#1e2333] text-[#8d93a5]"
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
                    isDayLighting ? "bg-amber-400 text-black" : "bg-[#1e2333] text-[#8d93a5]"
                  }`}
                >
                  {isDayLighting ? "DAY" : "NIGHT"}
                </button>
              </div>
            </div>

            <div className="pt-2 border-t border-[#222738] flex justify-end">
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                className="px-4 py-1.5 rounded-lg bg-[#d2f832] text-black font-bold text-xs uppercase"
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

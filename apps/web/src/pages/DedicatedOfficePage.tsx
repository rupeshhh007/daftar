import React, { useState, useEffect } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Sun,
  Settings,
} from "lucide-react";
import { OfficeCanvas, OfficeEventAdapter, DEFAULT_STATION_COORDINATES } from "@daftar/office-scene";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { OfficeMiniMap } from "../components/OfficeMiniMap";
import { FIXTURE_AGENTS, FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";

export const DedicatedOfficePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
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
    isApprovalPending,
    setActiveRunId,
    connectionStatus,
    setAgentsState,
  } = useOffice();

  const [showMiniMap, setShowMiniMap] = useState(true);
  const [scenarioApproval, setScenarioApproval] = useState<boolean | null>(null);

  const effectiveProjectId = projectId || currentProject?.id || "10000000-0000-4000-8000-000000000001";
  const projectName = currentProject?.name || "personal-os";

  const onlineAgentCount = Object.values(agentsState).filter(
    (a) => a.status !== "NOT_ACTIVATED"
  ).length;

  const isOnline = !previewMode && isBackendAvailable && connectionStatus === "connected";
  const statusLabel = previewMode
    ? "Sample Preview (4 agents)"
    : isOnline
    ? `${onlineAgentCount} agent${onlineAgentCount === 1 ? "" : "s"} online`
    : `Offline (0 agents online)`;

  const dotColor = previewMode
    ? "bg-amber-400"
    : isOnline && onlineAgentCount > 0
    ? "bg-emerald-400"
    : "bg-zinc-500";

  // Demo Scenarios for verifying animation, station mobility, active typing, and approval
  const handleScenarioReset = () => {
    enablePreviewMode();
    setScenarioApproval(false);
    const base = OfficeEventAdapter.reconcileFromSnapshot(FIXTURE_AGENTS, FIXTURE_RUN_SNAPSHOT);
    for (const [_, agent] of Object.entries(base)) {
      agent.status = "IDLE";
      agent.bubbleText = null;
      agent.targetPosition = { ...DEFAULT_STATION_COORDINATES[agent.role].home };
    }
    setAgentsState(base);
  };

  const handleScenarioActiveEngineer = () => {
    enablePreviewMode();
    setScenarioApproval(false);
    setAgentsState((prev) => {
      const next = { ...prev };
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
  };

  const handleScenarioManagerApproval = () => {
    enablePreviewMode();
    setScenarioApproval(true);
    setAgentsState((prev) => {
      const next = { ...prev };
      const mgr = Object.values(next).find((a) => a.role === "MANAGER");
      if (mgr) {
        mgr.status = "WAITING_FOR_APPROVAL";
        mgr.currentActivity = "awaiting_approval";
        mgr.bubbleText = "Plan proposed • Waiting for approval";
        mgr.bubbleType = "waiting";
        mgr.targetPosition = { x: 495, y: 110 }; // Lounge sofa beneath sign
      }
      return next;
    });
  };

  const handleScenarioWalk = () => {
    enablePreviewMode();
    setScenarioApproval(false);
    setAgentsState((prev) => {
      const next = { ...prev };
      const eng = Object.values(next).find((a) => a.role === "ENGINEER");
      if (eng) {
        // Toggle between table seat (645, 290) and high tech bench (740, 460)
        const atTable = Math.abs(eng.targetPosition.x - 645) < 15;
        eng.targetPosition = atTable ? { x: 740, y: 460 } : { x: 645, y: 290 };
        eng.bubbleText = atTable ? "Walking to workstation..." : "Returning to table...";
        eng.bubbleType = "info";
      }
      return next;
    });
  };

  // Cross-window sync & URL scenario activation
  useEffect(() => {
    const urlRunId = searchParams.get("runId");
    const pId = projectId || currentProject?.id;
    const storedRunId = pId ? localStorage.getItem(`daftar_active_run_${pId}`) : null;
    const effectiveRunId = urlRunId || storedRunId;

    if (effectiveRunId) {
      setActiveRunId(effectiveRunId);
    }

    const scenario = searchParams.get("scenario");
    if (searchParams.get("preview") === "true") {
      if (!previewMode) enablePreviewMode();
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
  }, [searchParams, projectId, currentProject, previewMode, enablePreviewMode, setActiveRunId]);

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

  return (
    <div className="relative w-full h-screen min-h-screen flex flex-col bg-[#0c0e14] overflow-hidden font-sans select-none text-[#edebe6]">
      {/* Sample Preview Mode Banner with Interactive Demo Scenarios */}
      {previewMode && (
        <div className="bg-amber-400 text-black text-xs font-mono font-bold py-1.5 px-4 text-center border-b-2 border-black flex flex-wrap items-center justify-between gap-2 shrink-0 z-40">
          <div className="flex items-center gap-2">
            <span>SAMPLE PREVIEW — NOT LIVE EXECUTION (DETERMINISTIC 4-AGENT ROSTER)</span>
            <button
              type="button"
              onClick={disablePreviewMode}
              className="underline hover:text-zinc-800 font-semibold text-[11px]"
            >
              [Exit Preview / Return to Live State]
            </button>
          </div>
          <div className="flex items-center gap-1.5 text-[11px]">
            <span className="font-bold uppercase tracking-wider text-black/75 mr-1">Demo Scenarios:</span>
            <button
              type="button"
              onClick={handleScenarioReset}
              className="px-2 py-0.5 rounded bg-black text-amber-300 hover:bg-zinc-800 font-mono transition-colors"
              title="Reset all 4 agents to idle seated positions"
            >
              4 Seated Idle
            </button>
            <button
              type="button"
              onClick={handleScenarioActiveEngineer}
              className="px-2 py-0.5 rounded bg-black text-sky-300 hover:bg-zinc-800 font-mono transition-colors"
              title="Activate Engineer typing animation with keystroke sparks"
            >
              Active Engineer
            </button>
            <button
              type="button"
              onClick={handleScenarioManagerApproval}
              className="px-2 py-0.5 rounded bg-black text-amber-300 hover:bg-zinc-800 font-mono transition-colors"
              title="Manager awaits approval at sofa with Central Approval Bubble"
            >
              Manager Approval
            </button>
            <button
              type="button"
              onClick={handleScenarioWalk}
              className="px-2 py-0.5 rounded bg-black text-[#d2f832] hover:bg-zinc-800 font-mono transition-colors"
              title="Demonstrate dynamic walking stride between stations"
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
              to={`/app/projects/${effectiveProjectId}`}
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
        <div className="flex items-center gap-3">
          <button
            type="button"
            className="w-8 h-8 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] border border-[#222738] flex items-center justify-center text-[#8d93a5] hover:text-white transition-colors"
            title="Toggle Lighting"
          >
            <Sun className="w-4 h-4" />
          </button>

          <div className="px-3 py-1.5 rounded-lg bg-[#141722] border border-[#222738] text-xs font-semibold text-[#edebe6] flex items-center gap-2">
            <span className={`w-2 h-2 rounded-full ${dotColor}`} />
            <span>{previewMode ? "Sample Mode" : isOnline ? "Live Office" : "Offline"}</span>
          </div>

          {!isPopup && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="btn-neo bg-[#d2f832] text-[#0c0e14] text-xs px-3.5 py-1.5 uppercase font-bold tracking-wider rounded-lg flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Popout</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Workspace Body: Pixel Canvas on Left, Docked HUD on Right (Reference 03 layout) */}
      <div className="relative flex-1 w-full h-full flex overflow-hidden">
        {/* Living Pixel Art Canvas Surface */}
        <div className="relative flex-1 h-full overflow-hidden bg-[#0c0e14]">
          {/* Offline notice when backend is disconnected and not in preview mode */}
          {!previewMode && !isBackendAvailable && (
            <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20 bg-[#141722]/95 border border-amber-800 p-4 rounded-xl shadow-2xl max-w-sm text-center backdrop-blur-md">
              <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold mb-1">
                BACKEND DISCONNECTED (:8000)
              </div>
              <p className="text-xs text-[#8d93a5] mb-3">
                Local API server is offline. Roster renders deterministic standby presence.
              </p>
              <button
                type="button"
                onClick={enablePreviewMode}
                className="btn-neo bg-[#d2f832] text-[#0c0e14] text-xs px-3 py-1.5 font-bold uppercase rounded-md mx-auto block"
              >
                Launch 4-Agent Preview Mode
              </button>
            </div>
          )}

          <OfficeCanvas
            agents={agentsState}
            selectedAgentId={selectedAgentId}
            onSelectAgent={selectAgent}
            reducedMotion={reducedMotion}
            isApprovalPending={scenarioApproval !== null ? scenarioApproval : isApprovalPending}
            className="w-full h-full"
          />

          {/* Bottom-left controls tip */}
          <div className="absolute bottom-3 left-4 z-20 flex items-center gap-3 text-[11px] font-mono text-[#5a627a] bg-[#0c0e14]/80 px-3 py-1 rounded border border-[#1e2333] backdrop-blur-sm">
            <span>Drag to pan</span>
            <span>•</span>
            <span>Scroll to zoom</span>
            <span>•</span>
            <span>Click agent to inspect</span>
          </div>
        </div>

        {/* Docked Right HUD Sidebar matching Reference 03 */}
        <aside className="w-80 h-full bg-[#0c0e14] border-l border-[#1e2333] flex flex-col justify-between shrink-0 overflow-y-auto z-20 p-4 space-y-4">
          <div className="space-y-4">
            {/* Header: Office Project Name */}
            <div className="flex items-center justify-between pb-2 border-b border-[#1e2333]">
              <div>
                <h3 className="font-bold text-sm text-white">Office</h3>
                <div className="text-[11px] text-[#8d93a5]">{projectName}</div>
              </div>
              <button
                type="button"
                className="text-[#8d93a5] hover:text-white transition-colors p-1"
                title="Office Settings"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>

            {/* Agent Roster List matching Reference 03 */}
            <div className="space-y-2">
              {agents.map((agent) => {
                const liveState = agentsState[agent.id];
                const isSelected = selectedAgentId === agent.id;
                const isWorking = liveState?.status === "ACTIVE";

                const desc =
                  agent.role === "MANAGER"
                    ? "Planning and direction"
                    : agent.role === "PRODUCT_MANAGER"
                    ? "Product & research"
                    : agent.role === "ENGINEER"
                    ? "Implementation"
                    : "Quality & review";

                const currentActivity = previewMode
                  ? agent.role === "MANAGER"
                    ? "Working on roadmap"
                    : agent.role === "PRODUCT_MANAGER"
                    ? "Defining requirements"
                    : agent.role === "ENGINEER"
                    ? "Building authentication"
                    : "Reviewing changes"
                  : isBackendAvailable
                  ? isWorking
                    ? "Executing active task"
                    : "Standby (Idle)"
                  : "Standby (Offline)";

                return (
                  <button
                    key={agent.id}
                    type="button"
                    onClick={() => selectAgent(agent.id)}
                    className={`w-full p-2 rounded-lg text-left transition-colors flex items-center gap-3 ${
                      isSelected
                        ? "bg-[#181d2c] border border-[#d2f832]/50 text-white"
                        : "hover:bg-[#141722] text-[#edebe6]"
                    }`}
                  >
                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isWorking ? "bg-blue-400" : isBackendAvailable ? "bg-emerald-400" : "bg-zinc-500"
                      }`}
                    />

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
                      <div className="text-[10px] text-[#5a627a] truncate font-mono">
                        {currentActivity}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Live Activity Feed matching Reference 03 */}
            <div className="pt-2 border-t border-[#1e2333] space-y-2.5">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-xs text-white">Live Activity</h4>
                <span className="text-[11px] text-blue-400 hover:underline cursor-pointer">
                  View all →
                </span>
              </div>

              {previewMode ? (
                <div className="space-y-2">
                  <div className="flex items-center gap-2.5 text-xs">
                    <div className="w-6 h-6 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                      <AgentPixelAvatar role="ENGINEER" variant="face" size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#edebe6] text-[11px] truncate">Engineer</div>
                      <div className="text-[10px] text-[#8d93a5] truncate">Pushed new changes</div>
                    </div>
                    <span className="text-[10px] text-[#5a627a] shrink-0">2m ago</span>
                  </div>

                  <div className="flex items-center gap-2.5 text-xs">
                    <div className="w-6 h-6 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                      <AgentPixelAvatar role="PRODUCT_MANAGER" variant="face" size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#edebe6] text-[11px] truncate">Product Manager</div>
                      <div className="text-[10px] text-[#8d93a5] truncate">Updated requirements</div>
                    </div>
                    <span className="text-[10px] text-[#5a627a] shrink-0">8m ago</span>
                  </div>

                  <div className="flex items-center gap-2.5 text-xs">
                    <div className="w-6 h-6 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                      <AgentPixelAvatar role="REVIEWER" variant="face" size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#edebe6] text-[11px] truncate">Reviewer</div>
                      <div className="text-[10px] text-[#8d93a5] truncate">Added review comments</div>
                    </div>
                    <span className="text-[10px] text-[#5a627a] shrink-0">12m ago</span>
                  </div>

                  <div className="flex items-center gap-2.5 text-xs">
                    <div className="w-6 h-6 rounded bg-[#141722] border border-[#222738] flex items-center justify-center p-0.5 shrink-0">
                      <AgentPixelAvatar role="MANAGER" variant="face" size={18} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="font-bold text-[#edebe6] text-[11px] truncate">Manager</div>
                      <div className="text-[10px] text-[#8d93a5] truncate">Updated mission plan</div>
                    </div>
                    <span className="text-[10px] text-[#5a627a] shrink-0">1h ago</span>
                  </div>
                </div>
              ) : (
                <div className="p-3 text-center text-xs text-[#8d93a5] bg-[#141722]/50 border border-[#1e2333] rounded-lg">
                  {isBackendAvailable ? (
                    <span>Real-time agent events stream here over SSE when a mission is active.</span>
                  ) : (
                    <span>Local backend standby. No active agent events recorded.</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* Bottom Interactive Mini-Map matching Reference 03 */}
          {showMiniMap && (
            <div className="pt-2">
              <OfficeMiniMap onClose={() => setShowMiniMap(false)} />
            </div>
          )}
        </aside>
      </div>
    </div>
  );
};

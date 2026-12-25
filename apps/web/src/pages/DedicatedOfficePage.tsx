import { NeedsMe } from "../components/NeedsMe";
import { OfficeReplay, historyFor, replayAgents } from "../components/OfficeReplay";
import { api } from "../api/client";
import React, { useState, useEffect, useCallback, useRef, useMemo } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Settings,
  X,
  Target,
} from "lucide-react";
import {
  OfficeEventAdapter,
  DEFAULT_STATION_COORDINATES,
} from "@daftar/office-scene/adapter";
import {
  type OfficeCanvasHandle,
  type AgentVisualStateMap,
} from "@daftar/office-scene";
import { StudioDialog } from "../components/StudioDialog";
import { OfficePerson } from "../components/OfficePerson";
import { OfficeMissionDesk } from "../components/OfficeMissionDesk";
import { OfficeMissionPicker } from "../components/OfficeMissionPicker";
import { OfficeMiniMap } from "../components/OfficeMiniMap";
import { useOfficeMission } from "../components/useOfficeMission";
import { generationDestination } from "../api/providerIdentity";
import { FIXTURE_AGENTS, FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import type { AgentStatus } from "../types";

type DemoScenario = "idle" | "engineer" | "approval" | "walk";

const OfficeCanvas = React.lazy(() =>
  import("@daftar/office-scene").then(module => ({ default: module.OfficeCanvas })),
);

const activityLabels: Record<string, string> = {
  awaiting_approval: "Awaiting approval", outlining: "Outlining plan",
  drafting_tasks: "Drafting tasks", revising_plan: "Revising plan",
  writing_tests: "Writing tests", standby: "Standby", working: "Working",
};
function activityLabel(status: AgentStatus | undefined, activity: string | null | undefined) {
  if (status === "NOT_ACTIVATED") return "Inactive";
  if (status === "ERROR") return "Needs attention";
  if (status === "WAITING_FOR_APPROVAL") return "Awaiting approval";
  return activity ? activityLabels[activity] || activity : status === "ACTIVE" ? "Working" : "Idle";
}

export const DedicatedOfficePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams, setSearchParams] = useSearchParams();
  const isPopup = searchParams.get("window") === "true" || searchParams.get("popup") === "true";

  const {
    currentProject,
    selectProject,
    agents,
    isBackendAvailable,
    previewMode,
    isLoading,
    error,
    enablePreviewMode,
    disablePreviewMode,
  } = useProjects();

  const {
    agentsState: liveAgents,
    setSnapshot,
    selectedAgentId,
    selectAgent,
    reducedMotion,
    toggleReducedMotion,
    isApprovalPending,
    setActiveRunId,
    liveRunId,
    runSnapshot,
    setAgentsState,
    cameraState,
    setCameraState,
    events,
    connectionStatus,
  } = useOffice();

  const [activeScenario, setActiveScenario] = useState<DemoScenario>("idle");
  const [showMiniMap, setShowMiniMap] = useState<boolean>(false);
  const [showSettingsModal, setShowSettingsModal] = useState<boolean>(false);

  const [scenarioApproval, setScenarioApproval] = useState<boolean | null>(null);
  const [livePositions, setLivePositions] = useState<Record<string, { x: number; y: number }>>({});

  const canvasRef = useRef<OfficeCanvasHandle | null>(null);

  const effectiveProjectId = projectId || currentProject?.id || "10000000-0000-4000-8000-000000000001";
  const projectReady = !projectId || currentProject?.id === projectId;
  const projectName = currentProject?.name || "Office";

  useEffect(() => {
    if (projectId && currentProject?.id !== projectId) void selectProject(projectId);
  }, [projectId, currentProject?.id, selectProject]);

  const run = !previewMode && runSnapshot?.run.project_id === effectiveProjectId ? runSnapshot.run.id : undefined;
  const { history, gap } = useMemo(() => historyFor(events, run), [events, run]);
  const [cursor, setCursor] = useState<{ run: string; seq: number } | null>(null);
  const [sync, setSync] = useState("");
  const seq = cursor && cursor.run === run && history[cursor.seq - 1] ? cursor.seq : 0;
  const replay = seq > 0;
  const past = useMemo(() => history.slice(0, seq), [history, seq]);
  const agentsState = useMemo(() => replay ? replayAgents(agents, past) : liveAgents,
    [replay, agents, past, liveAgents]);
  const visibleEvents = replay ? past : history;
  const replayApproval = [...past].reverse().find(e => ["approval.requested", "approval.resolved", "run.cancelled", "run.failed"].includes(e.type))?.type === "approval.requested";
  const syncVersion = useRef(0);
  useEffect(() => {
    setCursor(null);
    setSync("");
    return () => { syncVersion.current++; };
  }, [run]);
  async function returnLive() {
    if (!run) return;
    const version = ++syncVersion.current;
    setSync("Refreshing mission…");
    try {
      const snapshot = await api.getRun(run);
      if (syncVersion.current !== version) return;
      setSnapshot(snapshot);
      setCursor(null);
      setSync("");
    } catch {
      if (syncVersion.current === version) setSync("Couldn’t reconnect. Return to live to try again.");
    }
  }

  const activeAgentCount = Object.values(agentsState).filter(
    (a) => a.status === "ACTIVE"
  ).length;

  const waitingApprovalCount = Object.values(agentsState).filter(
    (a) => a.status === "WAITING_FOR_APPROVAL"
  ).length;

  const isConnected = !previewMode && isBackendAvailable && connectionStatus === "connected";
  const isConnecting = !previewMode && (isLoading || (isBackendAvailable &&
    (connectionStatus === "connecting" || connectionStatus === "reconnecting")));
  const statusLabel = previewMode ? "Sample preview" : isConnecting ? "Connecting…" : isConnected ? "Connected" : "Offline";
  const sceneAgents = useMemo<AgentVisualStateMap>(() => replay || isConnected || previewMode ? agentsState
    : Object.fromEntries(Object.entries(agentsState).map(([id, agent]) => [id, {
      ...agent, status: "IDLE", bubbleText: null, bubbleType: null, currentActivity: "Disconnected",
      targetPosition: agent.currentPosition,
    }])), [agentsState, isConnected, previewMode, replay]);
  const focusAgent = (id: string) => { selectAgent(id); canvasRef.current?.focusOnAgent(id); };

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

  useOfficeMission(projectReady ? effectiveProjectId : undefined, (replay ? run : null) || searchParams.get("runId"), previewMode ? null : liveRunId, setActiveRunId);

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
    const params = new URLSearchParams({ window: "true" });
    const runId = searchParams.get("runId") || (runSnapshot?.run.project_id === effectiveProjectId ? runSnapshot.run.id : null);
    if (runId) params.set("runId", runId);
    if (previewMode) { params.set("preview", "true"); if (searchParams.get("scenario")) params.set("scenario", searchParams.get("scenario")!); }
    const url = `/app/projects/${effectiveProjectId}/office?${params}`;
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

  if (!projectReady) return <main className="office-workspace min-h-screen flex flex-col items-center justify-center gap-4 bg-studio-paper text-studio-ink">
    {!isLoading && !isBackendAvailable && error && <span>Offline</span>}
    <p role={error ? "alert" : "status"}>{error ? "Couldn’t open this office." : "Opening office…"}</p>
    {error && <button className="studio-button" onClick={() => void selectProject(effectiveProjectId)}>Retry</button>}
    <Link className="studio-button" to={`/app/projects/${effectiveProjectId}${previewMode ? "?preview=true" : ""}`}>Back to project</Link>
    <Link className="studio-button" to="/app">Projects</Link>
  </main>;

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

      <header className="office-header workroom-header">
        <div className="office-identity">
          {!isPopup && <Link to={`/app/projects/${effectiveProjectId}${previewMode ? "?preview=true" : ""}`} aria-label="Back to project"><ArrowLeft size={20} /></Link>}
          <span className="office-wordmark">daftar.</span><span className="office-project-name">/ {projectName}</span>
        </div>
        <div className="office-header-actions">
          <span className={`office-connection${isConnected ? " is-connected" : ""}`}><i />{statusLabel}</span>
          <button type="button" className="office-icon-button" onClick={() => setShowSettingsModal(true)} aria-label="Office settings"><Settings size={18} /></button>
          {!isPopup && <button type="button" className="office-window-button" aria-label="Open window" onClick={openOfficeInNewWindow}><ExternalLink size={16} /><span>Open window</span></button>}
        </div>
      </header>
      <main className="office-body workroom-body">
        <section className="office-inspector workroom-inspector" aria-label="Work desk">
          <div className="office-desk-heading"><h1>{projectName}</h1><span>{replay ? "Replay" : previewMode ? "Preview" : `${activeAgentCount} working${waitingApprovalCount ? ` · ${waitingApprovalCount} waiting` : ""}`}</span></div>
          {!previewMode && !replay && <OfficeMissionPicker projectId={effectiveProjectId} current={runSnapshot?.run || null} pinned={Boolean(searchParams.get("runId"))} connected={isConnected} connecting={isConnecting} onSelect={id => {
            setSearchParams(previous => { const next = new URLSearchParams(previous); if (id) next.set("runId", id); else next.delete("runId"); return next; });
          }} />}
          {run && <OfficeReplay history={history} gap={gap} seq={seq} error={sync}
            seek={n => { syncVersion.current++; setSync(""); setCursor({run, seq:n}); }} exit={() => void returnLive()} />}
          {!previewMode && !replay && projectReady && <NeedsMe revision={events.at(-1)?.event_id} key={effectiveProjectId} project={effectiveProjectId} compact />}
          {!replay && <OfficeMissionDesk snapshot={previewMode ? FIXTURE_RUN_SNAPSHOT : runSnapshot?.run.project_id === effectiveProjectId ? runSnapshot : null} projectId={effectiveProjectId}
            connected={isConnected} preview={previewMode} role={selectedAgent?.role} />}
          <details className="office-event-log"><summary>Activity <span>{previewMode ? "Sample" : visibleEvents.length}</span></summary>
            {previewMode ? <p>Sample office — activity is illustrative.</p> : visibleEvents.length ? <ol>{visibleEvents.slice(-12).reverse().map(evt => <li key={`${evt.run_id}:${evt.run_seq}`}>
              <time dateTime={evt.occurred_at}>{new Date(evt.occurred_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time>
              <p>{evt.payload.message || evt.type.replace(/[._]/g, " ")}</p>
            </li>)}</ol> : <p>{isConnected ? "No activity yet" : "Activity unavailable offline"}</p>}
          </details>
          {showMiniMap && <OfficeMiniMap onClose={() => setShowMiniMap(false)} cameraState={cameraState} livePositions={livePositions}
            onNavigateCamera={(x, y) => canvasRef.current?.setCameraPosition(x, y)} />}
        </section>
        <section className="office-room-column" aria-label={replay ? "Replay room" : "Live room"}>
          <div className="office-stage workroom-stage">
            <div className="office-room-tab"><span>Office</span><span>{replay ? `Replay · #${seq}` : previewMode ? "Sample" : `${isConnected ? activeAgentCount : 0} working`}</span></div>
            {!previewMode && !isBackendAvailable && !isLoading && <div className="office-disconnected" role="status">Office disconnected <button type="button" onClick={enablePreviewMode}>Explore sample</button></div>}
            <React.Suspense fallback={<p className="p-6">Loading office artwork…</p>}>
            <OfficeCanvas ref={canvasRef} agents={sceneAgents} selectedAgentId={selectedAgentId}
              onSelectAgent={focusAgent} onCameraChange={setCameraState} onAgentPositionsChange={setLivePositions}
              reducedMotion={replay || reducedMotion || (!previewMode && !isConnected)} isApprovalPending={replay ? replayApproval : scenarioApproval ?? isApprovalPending} className="w-full h-full" />
            </React.Suspense>

          </div>
          <section className="office-people-dock" aria-label="Office team">
            {agents.map(agent => {
              const live = agentsState[agent.id];
              const status = live?.status ?? agent.status ?? (agent.enabled ? "IDLE" : "NOT_ACTIVATED");
              const activity = previewMode ? "Sample agent" : !isConnected && !replay ? "Disconnected" : activityLabel(status, live?.currentActivity);
              return <button key={agent.id} type="button" aria-pressed={selectedAgentId === agent.id}
                onClick={() => focusAgent(agent.id)} className="office-person-button">
                <OfficePerson role={agent.role} />
                <span><strong>{live?.displayName || agent.display_name}</strong><small>{activity}</small></span>
                <i data-status={replay || isConnected || previewMode ? status : "OFFLINE"} />
              </button>;
            })}
            {!agents.length && <p>{isLoading ? "Loading team…" : "No agents available"}</p>}
          </section>
          {selectedAgent && <section className="office-selected-person" aria-label="Selected agent">
            <OfficePerson role={selectedAgent.role} large />
            <div className="office-selected-details"><h2>{selectedAgent.displayName}</h2>
              <p>{replay || isConnected || previewMode ? activityLabel(selectedAgent.status, selectedAgent.currentActivity) : "Disconnected"}</p>
              {selectedAgent.model && <span>{generationDestination(selectedAgent.providerId)} · {selectedAgent.model}</span>}
              <div className="office-selected-actions"><button type="button" onClick={() => canvasRef.current?.focusOnAgent(selectedAgent.id)}><Target size={15} />Locate</button>
                {!replay && selectedAgent.activeRunId && <Link to={`/app/projects/${effectiveProjectId}/missions/${selectedAgent.activeRunId}${previewMode ? "?preview=true" : ""}#tasks`}>Open agent mission</Link>}
                <button type="button" onClick={() => { selectAgent(null); canvasRef.current?.resetCamera(); }}>Show whole team</button></div>
            </div>
            <button type="button" className="office-icon-button" aria-label="Close agent details" onClick={() => { selectAgent(null); canvasRef.current?.resetCamera(); }}><X size={18} /></button>
          </section>}
        </section>
      </main>

      {/* Settings Modal Dialog */}
      {showSettingsModal && (
        <StudioDialog label="Office preferences" onClose={() => setShowSettingsModal(false)}>
          <div className="bg-studio-paper border border-studio-line rounded-xl p-5 max-w-sm w-full space-y-4 shadow-2xl">
            <div className="flex items-center justify-between border-b border-studio-line pb-3">
              <h3 className="font-bold text-sm text-studio-ink flex items-center gap-2">
                <Settings className="w-4 h-4 text-studio-blue" />
                Office Preferences
              </h3>
              <button
                type="button"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close preferences"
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
                  aria-label="Reduced motion"
                  aria-pressed={reducedMotion}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold ${
                    reducedMotion ? "bg-studio-yellow text-black" : "bg-studio-paper text-studio-muted"
                  }`}
                >
                  {reducedMotion ? "On" : "Off"}
                </button>
              </div>

              <div className="flex items-center justify-between">
                <span>Map</span>
                <button
                  type="button"
                  onClick={() => setShowMiniMap((prev) => !prev)}
                  aria-label="Show office map"
                  aria-pressed={showMiniMap}
                  className={`px-2.5 py-1 rounded text-xs font-mono font-bold ${
                    showMiniMap ? "bg-studio-yellow text-black" : "bg-studio-paper text-studio-muted"
                  }`}
                >
                  {showMiniMap ? "On" : "Off"}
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
        </StudioDialog>
      )}
    </div>
  );
};

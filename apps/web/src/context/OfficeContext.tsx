import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from "react";
import { OfficeEventAdapter } from "@daftar/office-scene/adapter";
import {
  type AgentVisualState,
  type AgentVisualStateMap,
  type CameraState,
} from "@daftar/office-scene";
import {
  FIXTURE_EVENTS,
  FIXTURE_RUN_SNAPSHOT,
  FIXTURE_AGENTS,
} from "../fixtures/contractFixtures";
import type {
  ConnectionStatus,
  AgentResponse,
  EventEnvelope,
  RunSnapshotResponse,
} from "../types";
import { useProjects } from "./ProjectContext";
import { RunEventSubscriber } from "../api/events";
import { api } from "../api/client";

interface OfficeContextValue {
  agentsState: AgentVisualStateMap;
  selectedAgent: AgentVisualState | null;
  selectedAgentId: string | null;
  events: EventEnvelope[];
  runSnapshot: RunSnapshotResponse | null;
  connectionStatus: ConnectionStatus;
  reducedMotion: boolean;
  isApprovalPending: boolean;
  activeRunId: string | null;
  liveRunId: string | null;
  cameraState: CameraState | null;
  setCameraState: (camera: CameraState) => void;
  selectAgent: (agentId: string | null) => void;
  applyEvent: (event: EventEnvelope) => void;
  setSnapshot: (snapshot: RunSnapshotResponse | null) => void;
  setActiveRunId: (runId: string | null) => void;
  toggleReducedMotion: () => void;
  setAgentsState: React.Dispatch<React.SetStateAction<AgentVisualStateMap>>;
}

const OfficeContext = createContext<OfficeContextValue | null>(null);

function storedMotionPreference(): boolean | null {
  try {
    const value = window.localStorage.getItem("daftar_reduced_motion");
    return value === "true" ? true : value === "false" ? false : null;
  } catch { return null; }
}

function acceptSnapshot(current: RunSnapshotResponse | null, next: RunSnapshotResponse | null) {
  return current && next && current.run.id === next.run.id && current.run.next_seq > next.run.next_seq
    ? current
    : next;
}

export const OfficeProvider: React.FC<{ children: React.ReactNode; live?: boolean }> = ({ children, live = true }) => {
  const { agents, currentProject, previewMode, isBackendAvailable } = useProjects();
  const [visible, setVisible] = useState(() => document.visibilityState !== "hidden");
  const monitoring = live && visible;
  useEffect(() => {
    const change = () => setVisible(document.visibilityState !== "hidden");
    document.addEventListener("visibilitychange", change);
    return () => document.removeEventListener("visibilitychange", change);
  }, []);

  const [activeRunId, setActiveRunId] = useState<string | null>(null);
  const [runSnapshot, setRunSnapshot] = useState<RunSnapshotResponse | null>(null);
  const [events, setEvents] = useState<EventEnvelope[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [cameraState, setCameraState] = useState<CameraState | null>(null);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    const saved = storedMotionPreference();
    if (saved !== null) return saved;
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const change = () => { if (storedMotionPreference() === null) setReducedMotion(media.matches); };
    media.addEventListener("change", change);
    return () => media.removeEventListener("change", change);
  }, []);

  const [agentsState, setAgentsState] = useState<AgentVisualStateMap>({});
  const [roster, setRoster] = useState<AgentResponse[] | null>(null);
  const [rosterRevision, setRosterRevision] = useState(0);
  const [rosterAvailable, setRosterAvailable] = useState<boolean | null>(null);
  const subscriberRef = useRef<RunEventSubscriber | null>(null);
  const appliedEventKeys = useRef<Set<string>>(new Set());
  const eventCursors = useRef(new Map<string, number>());

  // Clear events and run state when switching projects to prevent state leakage
  useEffect(() => {
    setActiveRunId(null);
    setRunSnapshot(null);
    setEvents([]);
    setSelectedAgentId(null);
    setRoster(null);
    setRosterAvailable(null);
    appliedEventKeys.current.clear();
    eventCursors.current.clear();
    if (subscriberRef.current) {
      subscriberRef.current.disconnect();
      subscriberRef.current = null;
    }
  }, [currentProject?.id]);

  // Roster polling also discovers work started by another teammate/window and expires
  // abandoned worker leases even when no new mission event arrives.
  useEffect(() => {
    if (!monitoring || previewMode || !currentProject?.id || !isBackendAvailable) return;
    const projectId = currentProject.id;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const response = await api.getAgents(projectId);
        if (active) { setRoster(response.agents); setRosterAvailable(true); }
      } catch {
        if (active) setRosterAvailable(false);
      } finally {
        if (active) timer = setTimeout(refresh, 5000);
      }
    };
    void refresh();
    return () => { active = false; clearTimeout(timer); };
  }, [monitoring, currentProject?.id, previewMode, isBackendAvailable, rosterRevision]);

  useEffect(() => {
    if (!monitoring || previewMode || activeRunId || !currentProject?.id || !isBackendAvailable) return;
    let active = true;
    void api.listRuns(currentProject.id).then(({ items }) => {
      if (active && items[0]) setActiveRunId(items[0].id);
    }).catch(() => { if (active) setConnectionStatus("disconnected"); });
    return () => { active = false; };
  }, [monitoring, currentProject?.id, activeRunId, previewMode, isBackendAvailable]);

  // Initialize and reconcile visual state from agents and current snapshot
  useEffect(() => {
    if (previewMode) {
      setRunSnapshot(FIXTURE_RUN_SNAPSHOT);
      setEvents(FIXTURE_EVENTS);
      setConnectionStatus("preview_mode");
      const previewAgents = agents.length > 0 ? agents : FIXTURE_AGENTS;
      const initial = OfficeEventAdapter.reconcileFromSnapshot(
        previewAgents,
        FIXTURE_RUN_SNAPSHOT
      );
      setAgentsState(initial);
      return;
    }

    const liveRoster = roster ?? agents;
    if (liveRoster.length === 0) {
      setAgentsState({});
      setConnectionStatus(isBackendAvailable ? "connected" : "disconnected");
      return;
    }

    const initial = OfficeEventAdapter.reconcileFromSnapshot(liveRoster, runSnapshot);
    setAgentsState(initial);

    // If no active run is being streamed, report backend connectivity status truthfully
    if (!activeRunId) {
      setConnectionStatus(isBackendAvailable ? "connected" : "disconnected");
    }
  }, [agents, roster, previewMode, runSnapshot, isBackendAvailable, activeRunId]);

  // Wire live event subscriber lifecycle when activeRunId is set and not in preview mode
  useEffect(() => {
    if (!monitoring || previewMode || !activeRunId || !isBackendAvailable) {
      if (subscriberRef.current) {
        subscriberRef.current.disconnect();
        subscriberRef.current = null;
      }
      return;
    }

    let active = true;
    let version = 0;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshSnapshot = () => {
      const requested = ++version;
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        void api.getRun(activeRunId).then((snapshot) => {
          if (active && requested === version) setRunSnapshot((current) => acceptSnapshot(current, snapshot));
        }).catch((error) => {
          if (active) console.warn("Mission snapshot refresh failed:", error);
        });
      }, 100);
    };
    const subscriber = new RunEventSubscriber({
      runId: activeRunId,
      initialSeq: eventCursors.current.get(activeRunId) || 0,
      onEvent: (event) => {
        applyEvent(event);
        if (/^(agent\.|build\.|verification\.|publication\.)/.test(event.type)) {
          setRosterRevision((revision) => revision + 1);
        }
        if (event.run_id === activeRunId && (
          event.type.startsWith("run.") ||
          event.type === "plan.proposed" ||
          event.type.startsWith("build.") ||
          event.type.startsWith("verification.") ||
          event.type === "publication.updated" ||
          event.type.startsWith("approval.")
        )) refreshSnapshot();
      },
      onStatusChange: (status) => {
        setConnectionStatus(status);
        if (status === "connected") refreshSnapshot();
      },
      onError: (err) => {
        console.warn("Event subscriber encountered error:", err);
      },
    });

    subscriberRef.current = subscriber;
    subscriber.connect();

    return () => {
      active = false;
      version++;
      clearTimeout(refreshTimer);
      subscriber.disconnect();
      subscriberRef.current = null;
    };
  }, [monitoring, activeRunId, previewMode, isBackendAvailable]);

  const selectAgent = useCallback((agentId: string | null) => {
    setSelectedAgentId(agentId);
  }, []);

  const applyEvent = useCallback((event: EventEnvelope) => {
    const key = `${event.run_id}:${event.run_seq}`;
    if (appliedEventKeys.current.has(key)) {
      // Event already applied idempotently; ignore duplicate
      return;
    }
    appliedEventKeys.current.add(key);
    eventCursors.current.set(event.run_id, Math.max(eventCursors.current.get(event.run_id) || 0, event.run_seq));

    setEvents((prev) => {
      if (prev.some((e) => `${e.run_id}:${e.run_seq}` === key)) return prev;
      return [...prev, event];
    });

    setAgentsState((current) => OfficeEventAdapter.applyEvent(current, event));
  }, []);

  const setSnapshot = useCallback(
    (snapshot: RunSnapshotResponse | null) => {
      setRunSnapshot((current) => acceptSnapshot(current, snapshot));
    },
    []
  );

  const toggleReducedMotion = useCallback(() => {
    const next = !reducedMotion;
    setReducedMotion(next);
    try { window.localStorage.setItem("daftar_reduced_motion", String(next)); } catch { /* The current preference still works without browser storage. */ }
  }, [reducedMotion]);

  const selectedAgent = selectedAgentId ? agentsState[selectedAgentId] || null : null;
  const isApprovalPending = runSnapshot?.run.state === "AWAITING_APPROVAL";

  return (
    <OfficeContext.Provider
      value={{
        agentsState,
        selectedAgent,
        selectedAgentId,
        events,
        runSnapshot,
        connectionStatus: rosterAvailable === false ? "disconnected" : connectionStatus,
        reducedMotion,
        isApprovalPending,
        activeRunId,
        liveRunId: roster?.find(agent => agent.project_id === currentProject?.id && agent.status === "ACTIVE" && agent.active_run_id)?.active_run_id ?? null,
        cameraState,
        setCameraState,
        selectAgent,
        applyEvent,
        setSnapshot,
        setActiveRunId,
        toggleReducedMotion,
        setAgentsState,
      }}
    >
      {children}
    </OfficeContext.Provider>
  );
};

export const useOffice = (): OfficeContextValue => {
  const ctx = useContext(OfficeContext);
  if (!ctx) throw new Error("useOffice must be used within OfficeProvider");
  return ctx;
};

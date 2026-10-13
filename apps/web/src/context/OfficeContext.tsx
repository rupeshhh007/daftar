import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import {
  OfficeEventAdapter,
  type AgentVisualState,
  type AgentVisualStateMap,
} from "@daftar/office-scene";
import {
  FIXTURE_EVENTS,
  FIXTURE_RUN_SNAPSHOT,
} from "../fixtures/contractFixtures";
import type {
  ConnectionStatus,
  EventEnvelope,
  RunSnapshotResponse,
} from "../types";
import { useProjects } from "./ProjectContext";

interface OfficeContextValue {
  agentsState: AgentVisualStateMap;
  selectedAgent: AgentVisualState | null;
  selectedAgentId: string | null;
  events: EventEnvelope[];
  runSnapshot: RunSnapshotResponse | null;
  connectionStatus: ConnectionStatus;
  reducedMotion: boolean;
  isApprovalPending: boolean;
  selectAgent: (agentId: string | null) => void;
  applyEvent: (event: EventEnvelope) => void;
  setSnapshot: (snapshot: RunSnapshotResponse | null) => void;
  setConnectionStatus: (status: ConnectionStatus) => void;
  toggleReducedMotion: () => void;
}

const OfficeContext = createContext<OfficeContextValue | null>(null);

export const OfficeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { agents, previewMode } = useProjects();

  const [runSnapshot, setRunSnapshot] = useState<RunSnapshotResponse | null>(null);
  const [events, setEvents] = useState<EventEnvelope[]>([]);
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [connectionStatus, setConnectionStatus] = useState<ConnectionStatus>("connecting");
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window !== "undefined" && typeof window.matchMedia === "function") {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  // Agents visual state
  const [agentsState, setAgentsState] = useState<AgentVisualStateMap>({});

  // Initialize or reconcile when project agents or runSnapshot changes
  useEffect(() => {
    if (agents.length === 0) return;

    if (previewMode) {
      setRunSnapshot(FIXTURE_RUN_SNAPSHOT);
      setEvents(FIXTURE_EVENTS);
      setConnectionStatus("preview_mode");

      const initial = OfficeEventAdapter.reconcileFromSnapshot(
        agents,
        FIXTURE_RUN_SNAPSHOT
      );
      setAgentsState(initial);
    } else {
      const initial = OfficeEventAdapter.reconcileFromSnapshot(agents, runSnapshot);
      setAgentsState(initial);
      setConnectionStatus("connected");
    }
  }, [agents, previewMode, runSnapshot]);

  const selectAgent = useCallback((agentId: string | null) => {
    setSelectedAgentId(agentId);
  }, []);

  const applyEvent = useCallback((event: EventEnvelope) => {
    setEvents((prev) => {
      // Deduplicate
      if (prev.some((e) => e.run_seq === event.run_seq)) return prev;
      return [...prev, event];
    });

    setAgentsState((current) => OfficeEventAdapter.applyEvent(current, event));
  }, []);

  const setSnapshot = useCallback(
    (snapshot: RunSnapshotResponse | null) => {
      setRunSnapshot(snapshot);
      if (agents.length > 0) {
        setAgentsState(OfficeEventAdapter.reconcileFromSnapshot(agents, snapshot));
      }
    },
    [agents]
  );

  const toggleReducedMotion = useCallback(() => {
    setReducedMotion((prev) => !prev);
  }, []);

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
        connectionStatus,
        reducedMotion,
        isApprovalPending,
        selectAgent,
        applyEvent,
        setSnapshot,
        setConnectionStatus,
        toggleReducedMotion,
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

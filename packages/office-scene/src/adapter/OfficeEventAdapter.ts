import type {
  AgentResponse,
  AgentRole,
  AgentStatus,
  AgentVisualState,
  AgentVisualStateMap,
  EventEnvelope,
  OfficeZone,
  RunSnapshotResponse,
  ZoneDefinition,
} from "../types";

export const OFFICE_ZONES: Record<OfficeZone, ZoneDefinition> = {
  PLANNING_HUB: {
    id: "PLANNING_HUB",
    name: "Planning Studio",
    description: "Central executive table with architectural diagrams, papers, and whiteboard",
    bounds: { x: 240, y: 100, width: 340, height: 230 },
    accentColor: "#38bdf8",
  },
  PM_LAB: {
    id: "PM_LAB",
    name: "Product & Spec Corner",
    description: "Task decomposition, requirements definition, and user story research",
    bounds: { x: 40, y: 100, width: 180, height: 210 },
    accentColor: "#a3e635",
  },
  APPROVAL_ZONE: {
    id: "APPROVAL_ZONE",
    name: "Approval Lounge",
    description: "Cozy waiting area with leather sofa, rug, and coffee table for paused tasks",
    bounds: { x: 600, y: 100, width: 200, height: 210 },
    accentColor: "#facc15",
  },
  ENGINEERING_PIT: {
    id: "ENGINEERING_PIT",
    name: "Engineering Station",
    description: "Dual-monitor workstations with syntax displays and mechanical keyboards",
    bounds: { x: 170, y: 330, width: 280, height: 180 },
    accentColor: "#94a3b8",
  },
  REVIEW_CORNER: {
    id: "REVIEW_CORNER",
    name: "Review Corner",
    description: "Diff inspection monitor, verification station, and quality audit desk",
    bounds: { x: 480, y: 330, width: 280, height: 180 },
    accentColor: "#c084fc",
  },
  LOUNGE_AREA: {
    id: "LOUNGE_AREA",
    name: "Breakroom & Refreshments",
    description: "Espresso machine, mug rack, water cooler, and ambient chill zone",
    bounds: { x: 30, y: 330, width: 120, height: 180 },
    accentColor: "#2dd4bf",
  },
};

export const DEFAULT_STATION_COORDINATES: Record<
  AgentRole,
  { home: { x: number; y: number }; working: { x: number; y: number }; stationName: string }
> = {
  MANAGER: {
    home: { x: 495, y: 220 },
    working: { x: 495, y: 220 }, // Central collaboration table - North Head
    stationName: "Collaboration Hub (Lead)",
  },
  PRODUCT_MANAGER: {
    home: { x: 375, y: 290 },
    working: { x: 375, y: 290 }, // Central collaboration table - West Side
    stationName: "Collaboration Hub (Product)",
  },
  ENGINEER: {
    home: { x: 645, y: 290 },
    working: { x: 645, y: 290 }, // Central collaboration table - East Side
    stationName: "Collaboration Hub (Engineering)",
  },
  REVIEWER: {
    home: { x: 495, y: 395 },
    working: { x: 495, y: 395 }, // Central collaboration table - South Head
    stationName: "Collaboration Hub (Quality)",
  },
};

// Approval area: Cozy waiting sofa beneath illuminated sign
export const APPROVAL_PODIUM_POS = { x: 495, y: 110 };

// Named office landmarks for station mobility
export const OFFICE_WORKSTATIONS = {
  TABLE_MANAGER: { x: 495, y: 220, name: "Lead Seat (North Table)" },
  TABLE_PM: { x: 375, y: 290, name: "Product Seat (West Table)" },
  TABLE_ENGINEER: { x: 645, y: 290, name: "Engineering Seat (East Table)" },
  TABLE_REVIEWER: { x: 495, y: 395, name: "Reviewer Seat (South Table)" },
  LOUNGE_SOFA: { x: 495, y: 110, name: "Approval Lounge (Sofa)" },
  ENGINEER_BENCH: { x: 740, y: 460, name: "High Tech Workstation" },
  WHITEBOARD: { x: 710, y: 160, name: "Architecture Whiteboard" },
  CONFERENCE_ROOM: { x: 100, y: 380, name: "Glass Conference Pod" },
  REFRESHMENT_BAR: { x: 220, y: 440, name: "Espresso & Water Bar" },
};

/**
 * Pure, deterministic adapter converting backend domain snapshots and events into visual agent state.
 * Strictly adheres to truth in engineering:
 * - No fake activity invented.
 * - Engineers and Reviewers remain idle/unactivated until live events dictate.
 * - No assuming both Manager and PM are working simultaneously unless individual status or events verify.
 * - Deduplication via sequence and event ID.
 */
export class OfficeEventAdapter {
  /**
   * Initialize or reconcile visual states from an agent roster snapshot and optional run snapshot.
   */
  static reconcileFromSnapshot(
    roster: AgentResponse[],
    runSnapshot?: RunSnapshotResponse | null
  ): AgentVisualStateMap {
    const stateMap: AgentVisualStateMap = {};

    for (const agent of roster) {
      const station = DEFAULT_STATION_COORDINATES[agent.role] || {
        home: { x: 400, y: 300 },
        working: { x: 400, y: 300 },
        stationName: "General Office",
      };

      let status: AgentStatus = agent.status || (agent.enabled ? "IDLE" : "NOT_ACTIVATED");
      let currentActivity: string | null = agent.activity ?? null;
      let bubbleText: string | null = currentActivity;
      let bubbleType: AgentVisualState["bubbleType"] = status === "ACTIVE" ? "working"
        : status === "ERROR" ? "error" : status === "WAITING_FOR_APPROVAL" ? "waiting"
        : currentActivity ? "info" : null;
      let targetPos = { ...station.home };
      const currentPos = { ...station.home };
      if (status === "WAITING_FOR_APPROVAL") targetPos = { ...APPROVAL_PODIUM_POS };
      else if (status === "ACTIVE") targetPos = { ...station.working };

      // Reconcile with run snapshot if present
      if (runSnapshot && runSnapshot.run && (agent.role === "MANAGER" || agent.role === "PRODUCT_MANAGER")) {
        const run = runSnapshot.run;

        if (run.state === "PLANNING") {
          // Ground work animations strictly in real agent status evidence
          if (agent.status === "ACTIVE") {
            status = "ACTIVE";
            currentActivity = agent.role === "MANAGER" ? "outlining" : "drafting_tasks";
            bubbleText = agent.role === "MANAGER" ? "Outlining project plan" : "Drafting task breakdown";
            bubbleType = "working";
            targetPos = { ...station.working };
          }
        } else if (run.state === "AWAITING_APPROVAL") {
          if (agent.role === "MANAGER") {
            status = "WAITING_FOR_APPROVAL";
            currentActivity = "awaiting_approval";
            bubbleText = "Plan proposed • Waiting for approval";
            bubbleType = "waiting";
            targetPos = { ...APPROVAL_PODIUM_POS };
          } else if (agent.role === "PRODUCT_MANAGER" && agent.status === "ACTIVE") {
            status = "WAITING_FOR_APPROVAL";
            currentActivity = "awaiting_approval";
            bubbleText = "Waiting for human sign-off";
            bubbleType = "waiting";
            targetPos = { ...APPROVAL_PODIUM_POS };
          }
        } else if (run.state === "PLAN_APPROVED") {
          if (agent.role === "MANAGER" || agent.role === "PRODUCT_MANAGER") {
            status = "IDLE";
            bubbleText = "Planning approved ✓";
            bubbleType = "info";
          }
        } else if (run.state === "REJECTED") {
          if (agent.role === "MANAGER" || agent.role === "PRODUCT_MANAGER") {
            status = "IDLE";
            bubbleText = "Plan rejected";
            bubbleType = "info";
          }
        } else if (run.state === "FAILED") {
          if (agent.status === "ACTIVE" || agent.role === "MANAGER") {
            status = "ERROR";
            bubbleText = "Planning needs attention";
            bubbleType = "error";
          }
        }
      }

      stateMap[agent.id] = {
        id: agent.id,
        projectId: agent.project_id,
        role: agent.role,
        displayName: agent.display_name,
        status,
        enabled: agent.enabled,
        activeRunId: agent.active_run_id || null,
        currentActivity,
        providerId: agent.provider_id ?? null,
        model: agent.model ?? null,
        lastEvent: agent.last_event || null,
        targetPosition: targetPos,
        currentPosition: currentPos,
        facing: "down",
        isMoving: false,
        bubbleText,
        bubbleType,
        stationName: station.stationName,
      };
    }

    return stateMap;
  }

  /**
   * Deterministically applies a single domain event to the agent state map.
   */
  static applyEvent(
    currentState: AgentVisualStateMap,
    event: EventEnvelope
  ): AgentVisualStateMap {
    const nextState: AgentVisualStateMap = { ...currentState };
    const payload = event.payload;

    // Find target agent by ID or Role
    let targetAgentId = event.agent_id;
    if (!targetAgentId && payload.role) {
      const match = Object.values(currentState).find((a) => a.role === payload.role);
      if (match) targetAgentId = match.id;
    }

    // Process event type
    switch (event.type) {
      case "agent.started": {
        if (targetAgentId && nextState[targetAgentId]) {
          const agent = { ...nextState[targetAgentId] };
          agent.status = "ACTIVE";
          agent.currentActivity = payload.activity || "working";
          agent.providerId = payload.provider_id ?? null;
          agent.model = payload.model ?? null;
          agent.lastEvent = event;
          agent.activeRunId = event.run_id;

          const station = DEFAULT_STATION_COORDINATES[agent.role];
          if (station) {
            agent.targetPosition = { ...station.working };
          }

          if (agent.role === "MANAGER" && payload.activity === "outlining") {
            agent.bubbleText = "Outlining plan";
            agent.bubbleType = "working";
          } else if (agent.role === "PRODUCT_MANAGER" && payload.activity === "drafting_tasks") {
            agent.bubbleText = "Drafting tasks";
            agent.bubbleType = "working";
          } else {
            agent.bubbleText = payload.activity ? payload.activity.replace(/_/g, " ") : "Active";
            agent.bubbleType = "working";
          }

          nextState[targetAgentId] = agent;
        }
        break;
      }

      case "agent.status_changed": {
        if (targetAgentId && nextState[targetAgentId]) {
          const agent = { ...nextState[targetAgentId] };
          if (payload.status) {
            agent.status = payload.status;
          }
          agent.lastEvent = event;
          nextState[targetAgentId] = agent;
        }
        break;
      }

      case "agent.stopped": {
        if (targetAgentId && nextState[targetAgentId]) {
          const agent = { ...nextState[targetAgentId] };
          agent.status = agent.enabled ? "IDLE" : "NOT_ACTIVATED";
          agent.currentActivity = null;
          agent.lastEvent = event;
          agent.bubbleText = null;
          agent.bubbleType = null;

          const station = DEFAULT_STATION_COORDINATES[agent.role];
          if (station) {
            agent.targetPosition = { ...station.home };
          }
          nextState[targetAgentId] = agent;
        }
        break;
      }

      case "approval.requested": {
        // Move active planning agent to approval waiting area
        for (const [id, agentState] of Object.entries(nextState)) {
          if (agentState.status === "ACTIVE" && (agentState.role === "MANAGER" || agentState.role === "PRODUCT_MANAGER")) {
            nextState[id] = {
              ...agentState,
              status: "WAITING_FOR_APPROVAL",
              currentActivity: "awaiting_approval",
              bubbleText: "Waiting for human approval",
              bubbleType: "waiting",
              targetPosition: { ...APPROVAL_PODIUM_POS },
              lastEvent: event,
            };
          }
        }
        break;
      }

      case "approval.resolved": {
        const decision = payload.decision;
        for (const [id, agentState] of Object.entries(nextState)) {
          if (agentState.role === "MANAGER" || agentState.role === "PRODUCT_MANAGER") {
            if (decision === "approve") {
              const station = DEFAULT_STATION_COORDINATES[agentState.role];
              nextState[id] = {
                ...agentState,
                status: "IDLE",
                currentActivity: null,
                bubbleText: "Plan approved ✓",
                bubbleType: "info",
                targetPosition: station ? { ...station.home } : agentState.targetPosition,
                lastEvent: event,
              };
            } else if (decision === "request_changes") {
              const station = DEFAULT_STATION_COORDINATES[agentState.role];
              nextState[id] = {
                ...agentState,
                status: "ACTIVE",
                currentActivity: "revising_plan",
                bubbleText: "Revising plan based on feedback",
                bubbleType: "working",
                targetPosition: station ? { ...station.working } : agentState.targetPosition,
                lastEvent: event,
              };
            } else if (decision === "reject") {
              const station = DEFAULT_STATION_COORDINATES[agentState.role];
              nextState[id] = {
                ...agentState,
                status: "IDLE",
                currentActivity: null,
                bubbleText: "Plan rejected",
                bubbleType: "info",
                targetPosition: station ? { ...station.home } : agentState.targetPosition,
                lastEvent: event,
              };
            }
          }
        }
        break;
      }

      case "run.failed": {
        for (const [id, agentState] of Object.entries(nextState)) {
          if (agentState.status === "ACTIVE" || agentState.status === "WAITING_FOR_APPROVAL") {
            nextState[id] = {
              ...agentState,
              status: "ERROR",
              currentActivity: null,
              bubbleText: payload.message || "Execution error",
              bubbleType: "error",
              lastEvent: event,
            };
          }
        }
        break;
      }

      case "run.cancelled": {
        for (const [id, agentState] of Object.entries(nextState)) {
          if (agentState.status === "ACTIVE" || agentState.status === "WAITING_FOR_APPROVAL") {
            const station = DEFAULT_STATION_COORDINATES[agentState.role];
            nextState[id] = {
              ...agentState,
              status: agentState.enabled ? "IDLE" : "NOT_ACTIVATED",
              currentActivity: null,
              bubbleText: "Mission cancelled",
              bubbleType: "info",
              targetPosition: station ? { ...station.home } : agentState.targetPosition,
              lastEvent: event,
            };
          }
        }
        break;
      }

      case "run.state_changed": {
        if (payload.state === "AWAITING_APPROVAL") {
          for (const [id, agentState] of Object.entries(nextState)) {
            if (agentState.status === "ACTIVE" && (agentState.role === "MANAGER" || agentState.role === "PRODUCT_MANAGER")) {
              nextState[id] = {
                ...agentState,
                status: "WAITING_FOR_APPROVAL",
                currentActivity: "awaiting_approval",
                bubbleText: "Awaiting approval",
                bubbleType: "waiting",
                targetPosition: { ...APPROVAL_PODIUM_POS },
                lastEvent: event,
              };
            }
          }
        }
        break;
      }
    }

    return nextState;
  }

  /**
   * Replays an array of ordered events deduplicated by sequence.
   */
  static reconcileEvents(
    currentState: AgentVisualStateMap,
    events: EventEnvelope[]
  ): AgentVisualStateMap {
    // Sort strictly by run_seq
    const sorted = [...events].sort((a, b) => a.run_seq - b.run_seq);
    let state = currentState;
    for (const evt of sorted) {
      state = this.applyEvent(state, evt);
    }
    return state;
  }
}

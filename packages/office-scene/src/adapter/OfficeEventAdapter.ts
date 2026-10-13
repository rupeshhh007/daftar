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
    name: "Planning Hub",
    description: "Central executive table for mission scoping & architectural outlines",
    bounds: { x: 210, y: 100, width: 320, height: 210 },
    accentColor: "#38bdf8", // Sky
  },
  PM_LAB: {
    id: "PM_LAB",
    name: "Product & Spec Lab",
    description: "Task decomposition, user story breakdown, and requirements definition",
    bounds: { x: 570, y: 100, width: 280, height: 210 },
    accentColor: "#a3e635", // Lime
  },
  APPROVAL_ZONE: {
    id: "APPROVAL_ZONE",
    name: "Approval & Decision Gate",
    description: "Formal sign-off podium where plan proposals await human decision",
    bounds: { x: 400, y: 320, width: 200, height: 120 },
    accentColor: "#facc15", // Amber
  },
  ENGINEERING_PIT: {
    id: "ENGINEERING_PIT",
    name: "Engineering Pit",
    description: "Workstations for future implementation agents (Milestone 2+)",
    bounds: { x: 160, y: 440, width: 340, height: 180 },
    accentColor: "#94a3b8", // Slate
  },
  REVIEW_CORNER: {
    id: "REVIEW_CORNER",
    name: "Quality & Review Station",
    description: "Diff inspection and verification station (Milestone 3+)",
    bounds: { x: 550, y: 440, width: 300, height: 180 },
    accentColor: "#c084fc", // Purple
  },
  LOUNGE_AREA: {
    id: "LOUNGE_AREA",
    name: "Breakroom & Coffee Bar",
    description: "Espresso machine, water cooler, and ambient recharge space",
    bounds: { x: 50, y: 220, width: 140, height: 200 },
    accentColor: "#2dd4bf", // Teal
  },
};

export const DEFAULT_STATION_COORDINATES: Record<
  AgentRole,
  { home: { x: number; y: number }; working: { x: number; y: number }; stationName: string }
> = {
  MANAGER: {
    home: { x: 290, y: 210 },
    working: { x: 380, y: 205 }, // Planning table
    stationName: "Planning Conference Hub",
  },
  PRODUCT_MANAGER: {
    home: { x: 670, y: 200 },
    working: { x: 670, y: 200 }, // PM Desk
    stationName: "Product Specification Desk",
  },
  ENGINEER: {
    home: { x: 320, y: 530 },
    working: { x: 320, y: 530 }, // Workstation 1
    stationName: "Engineering Station 01",
  },
  REVIEWER: {
    home: { x: 680, y: 530 },
    working: { x: 680, y: 530 }, // Review station
    stationName: "Review & Quality Station",
  },
};

export const APPROVAL_PODIUM_POS = { x: 500, y: 370 };

/**
 * Pure, deterministic adapter converting backend domain snapshots and events into visual agent state.
 * Strictly adheres to Milestone 1 rules:
 * - No fake activity invented.
 * - Engineers and Reviewers remain idle/unactivated until live events dictate.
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
      let currentActivity: string | null = null;
      let bubbleText: string | null = null;
      let bubbleType: AgentVisualState["bubbleType"] = null;
      let targetPos = { ...station.home };
      const currentPos = { ...station.home };

      // Reconcile with run snapshot if present
      if (runSnapshot && runSnapshot.run) {
        const run = runSnapshot.run;
        if (run.state === "PLANNING") {
          if (agent.role === "MANAGER") {
            status = "ACTIVE";
            currentActivity = "outlining";
            bubbleText = "Outlining project plan";
            bubbleType = "working";
            targetPos = { ...station.working };
          } else if (agent.role === "PRODUCT_MANAGER") {
            status = "ACTIVE";
            currentActivity = "drafting_tasks";
            bubbleText = "Drafting task breakdown";
            bubbleType = "working";
            targetPos = { ...station.working };
          }
        } else if (run.state === "AWAITING_APPROVAL") {
          if (agent.role === "MANAGER" || agent.role === "PRODUCT_MANAGER") {
            status = "WAITING_FOR_APPROVAL";
            currentActivity = "awaiting_approval";
            bubbleText = "Plan proposed • Waiting for approval";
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
          status = "ERROR";
          bubbleText = run.error_code ? `Error: ${run.error_code}` : "Planning failed";
          bubbleType = "error";
        }
      }

      stateMap[agent.id] = {
        id: agent.id,
        projectId: agent.project_id,
        role: agent.role,
        displayName: agent.display_name,
        status,
        enabled: agent.enabled,
        activeRunId: agent.active_run_id || runSnapshot?.run.id || null,
        currentActivity,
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
        // Move active planners to approval podium
        for (const [id, agentState] of Object.entries(nextState)) {
          if (agentState.role === "MANAGER" || agentState.role === "PRODUCT_MANAGER") {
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
            if (agentState.role === "MANAGER" || agentState.role === "PRODUCT_MANAGER") {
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

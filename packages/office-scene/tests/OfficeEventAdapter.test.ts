import { describe, expect, it } from "vitest";
import {
  APPROVAL_PODIUM_POS,
  DEFAULT_STATION_COORDINATES,
  OfficeEventAdapter,
} from "../src/adapter/OfficeEventAdapter";
import type { AgentResponse, EventEnvelope } from "../src/types";

describe("OfficeEventAdapter", () => {
  const mockRoster: AgentResponse[] = [
    {
      id: "agent-1",
      project_id: "proj-1",
      role: "MANAGER",
      display_name: "Manager",
      persona_version: "v1",
      enabled: true,
      status: "IDLE",
      created_at: "2026-10-13T08:00:00Z",
    },
    {
      id: "agent-2",
      project_id: "proj-1",
      role: "PRODUCT_MANAGER",
      display_name: "Product Manager",
      persona_version: "v1",
      enabled: true,
      status: "IDLE",
      created_at: "2026-10-13T08:00:00Z",
    },
    {
      id: "agent-3",
      project_id: "proj-1",
      role: "ENGINEER",
      display_name: "Engineer",
      persona_version: "v1",
      enabled: false,
      status: "NOT_ACTIVATED",
      created_at: "2026-10-13T08:00:00Z",
    },
    {
      id: "agent-4",
      project_id: "proj-1",
      role: "REVIEWER",
      display_name: "Reviewer",
      persona_version: "v1",
      enabled: false,
      status: "NOT_ACTIVATED",
      created_at: "2026-10-13T08:00:00Z",
    },
  ];

  it("initializes truthful visual states from roster snapshot", () => {
    const states = OfficeEventAdapter.reconcileFromSnapshot(mockRoster);
    expect(Object.keys(states)).toHaveLength(4);

    expect(states["agent-1"].status).toBe("IDLE");
    expect(states["agent-1"].role).toBe("MANAGER");
    expect(states["agent-1"].targetPosition).toEqual(
      DEFAULT_STATION_COORDINATES.MANAGER.home
    );

    expect(states["agent-3"].status).toBe("NOT_ACTIVATED");
    expect(states["agent-3"].enabled).toBe(false);

    expect(states["agent-4"].status).toBe("NOT_ACTIVATED");
    expect(states["agent-4"].enabled).toBe(false);
  });

  it("restores real engineering and automated verification activity from the roster", () => {
    const states = OfficeEventAdapter.reconcileFromSnapshot(mockRoster.map((agent) => {
      if (agent.role === "ENGINEER") return {
        ...agent, enabled: true, status: "WAITING_FOR_APPROVAL" as const,
        activity: "Patch ready for human review", active_run_id: "run-build",
      };
      if (agent.role === "REVIEWER") return {
        ...agent, enabled: true, status: "ACTIVE" as const,
        activity: "Running lint", active_run_id: "run-check",
      };
      return agent;
    }));
    expect(states["agent-3"].bubbleText).toBe("Patch ready for human review");
    expect(states["agent-3"].bubbleType).toBe("waiting");
    expect(states["agent-3"].activeRunId).toBe("run-build");
    expect(states["agent-4"].currentActivity).toBe("Running lint");
    expect(states["agent-4"].bubbleType).toBe("working");
    expect(states["agent-1"].activeRunId).toBeNull();
  });

  it("transitions Manager to ACTIVE when agent.started(outlining) is received", () => {
    const initial = OfficeEventAdapter.reconcileFromSnapshot(mockRoster);

    const event: EventEnvelope = {
      schema_version: "1",
      event_id: "evt-1",
      run_id: "run-1",
      run_seq: 1,
      type: "agent.started",
      agent_id: "agent-1",
      occurred_at: "2026-10-13T08:05:00Z",
      payload: {
        role: "MANAGER",
        activity: "outlining",
      },
    };

    const next = OfficeEventAdapter.applyEvent(initial, event);
    expect(next["agent-1"].status).toBe("ACTIVE");
    expect(next["agent-1"].currentActivity).toBe("outlining");
    expect(next["agent-1"].bubbleText).toBe("Outlining plan");
    expect(next["agent-1"].targetPosition).toEqual(
      DEFAULT_STATION_COORDINATES.MANAGER.working
    );
  });

  it("restores provider identity from actual state and clears it for an unknown run", () => {
    const initial = OfficeEventAdapter.reconcileFromSnapshot(mockRoster.map(agent =>
      agent.id === "agent-1" ? { ...agent, provider_id: "chatgpt_plan", model: "pinned-model" } : agent
    ));
    expect(initial["agent-1"].providerId).toBe("chatgpt_plan");
    expect(initial["agent-1"].model).toBe("pinned-model");
    const event: EventEnvelope = {
      schema_version: "1", event_id: "identity-event", run_id: "new-run", run_seq: 1,
      type: "agent.started", agent_id: "agent-1", occurred_at: "2026-10-28T08:00:00Z",
      payload: { role: "MANAGER", activity: "outlining", provider_id: "chatgpt_plan", model: "new-model" },
    };
    const updated = OfficeEventAdapter.applyEvent(initial, event);
    expect(updated["agent-1"].model).toBe("new-model");
    const legacy = OfficeEventAdapter.applyEvent(updated, { ...event, payload: { role: "MANAGER", activity: "outlining" } });
    expect(legacy["agent-1"].providerId).toBeNull();
    expect(legacy["agent-1"].model).toBeNull();
  });

  it("moves active planners to approval podium when approval.requested occurs", () => {
    const initial = OfficeEventAdapter.reconcileFromSnapshot(mockRoster);
    const active = OfficeEventAdapter.applyEvent(initial, {
      schema_version: "1",
      event_id: "evt-1",
      run_id: "run-1",
      run_seq: 1,
      type: "agent.started",
      agent_id: "agent-1",
      occurred_at: "2026-10-13T08:05:00Z",
      payload: { role: "MANAGER", activity: "outlining" },
    });

    const approvalEvt: EventEnvelope = {
      schema_version: "1",
      event_id: "evt-2",
      run_id: "run-1",
      run_seq: 2,
      type: "approval.requested",
      agent_id: null,
      occurred_at: "2026-10-13T08:06:00Z",
      payload: { approval_id: "appr-1", plan_id: "plan-1" },
    };

    const awaiting = OfficeEventAdapter.applyEvent(active, approvalEvt);
    expect(awaiting["agent-1"].status).toBe("WAITING_FOR_APPROVAL");
    expect(awaiting["agent-1"].bubbleText).toBe("Waiting for human approval");
    expect(awaiting["agent-1"].targetPosition).toEqual(APPROVAL_PODIUM_POS);
  });

  it("handles approval decisions idempotently and resets position on approval", () => {
    const initial = OfficeEventAdapter.reconcileFromSnapshot(mockRoster);
    const resolvedEvt: EventEnvelope = {
      schema_version: "1",
      event_id: "evt-3",
      run_id: "run-1",
      run_seq: 3,
      type: "approval.resolved",
      agent_id: null,
      occurred_at: "2026-10-13T08:07:00Z",
      payload: { decision: "approve" },
    };

    const resolved = OfficeEventAdapter.applyEvent(initial, resolvedEvt);
    expect(resolved["agent-1"].status).toBe("IDLE");
    expect(resolved["agent-1"].bubbleText).toBe("Plan approved ✓");
    expect(resolved["agent-1"].targetPosition).toEqual(
      DEFAULT_STATION_COORDINATES.MANAGER.home
    );
  });

  it("orders and applies out-of-order events strictly by run_seq", () => {
    const initial = OfficeEventAdapter.reconcileFromSnapshot(mockRoster);

    const event1: EventEnvelope = {
      schema_version: "1",
      event_id: "evt-1",
      run_id: "run-1",
      run_seq: 1,
      type: "agent.started",
      agent_id: "agent-1",
      occurred_at: "2026-10-13T08:05:00Z",
      payload: { role: "MANAGER", activity: "outlining" },
    };

    const event2: EventEnvelope = {
      schema_version: "1",
      event_id: "evt-2",
      run_id: "run-1",
      run_seq: 2,
      type: "agent.stopped",
      agent_id: "agent-1",
      occurred_at: "2026-10-13T08:06:00Z",
      payload: { role: "MANAGER" },
    };

    // Pass in reverse order [event2, event1]
    const result = OfficeEventAdapter.reconcileEvents(initial, [event2, event1]);
    expect(result["agent-1"].status).toBe("IDLE");
    expect(result["agent-1"].currentActivity).toBeNull();
  });
});

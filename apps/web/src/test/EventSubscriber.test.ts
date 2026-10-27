import { describe, expect, it, beforeEach, afterEach } from "vitest";
import { RunEventSubscriber } from "../api/events";
import type { EventEnvelope } from "../types";

// Mock EventSource
class MockEventSource {
  public url: string;
  public onopen: (() => void) | null = null;
  public onmessage: ((e: MessageEvent) => void) | null = null;
  public onerror: ((e: Event) => void) | null = null;
  private listeners: Map<string, ((e: MessageEvent) => void)[]> = new Map();

  constructor(url: string) {
    this.url = url;
  }

  public addEventListener(type: string, listener: (e: MessageEvent) => void) {
    if (!this.listeners.has(type)) {
      this.listeners.set(type, []);
    }
    this.listeners.get(type)!.push(listener);
  }

  public emitNamedEvent(type: string, data: any) {
    const list = this.listeners.get(type) || [];
    const event = { data: JSON.stringify(data) } as MessageEvent;
    for (const listener of list) {
      listener(event);
    }
  }

  public close() {}
}

describe("RunEventSubscriber", () => {
  let originalEventSource: any;

  beforeEach(() => {
    originalEventSource = globalThis.EventSource;
    globalThis.EventSource = MockEventSource as any;
  });

  afterEach(() => {
    globalThis.EventSource = originalEventSource;
  });

  it("registers listeners for named SSE event types and passes cursor query parameter", () => {
    const receivedEvents: EventEnvelope[] = [];
    const subscriber = new RunEventSubscriber({
      runId: "run-101",
      initialSeq: 5,
      onEvent: (e) => receivedEvents.push(e),
      onStatusChange: () => {},
    });

    subscriber.connect();

    // Verify cursor query parameter in URL
    const mockInstance = (subscriber as any).eventSource as MockEventSource;
    expect(mockInstance.url).toContain("after_seq=5");

    // Emit named event
    const sampleEvent: EventEnvelope = {
      schema_version: "1",
      event_id: "evt-10",
      run_id: "run-101",
      run_seq: 6,
      type: "agent.started",
      agent_id: "agent-1",
      occurred_at: new Date().toISOString(),
      payload: { role: "MANAGER", activity: "outlining" },
    };

    mockInstance.emitNamedEvent("agent.started", sampleEvent);

    expect(receivedEvents).toHaveLength(1);
    expect(receivedEvents[0].run_seq).toBe(6);
    expect(subscriber.getCursor()).toBe(6);

    // Verify composite deduplication
    mockInstance.emitNamedEvent("agent.started", sampleEvent);
    expect(receivedEvents).toHaveLength(1);

    subscriber.disconnect();
  });
  it("delivers every named build event and advances the reconnect cursor", () => {
    const received: EventEnvelope[] = [];
    const subscriber = new RunEventSubscriber({
      runId: "run-build",
      onEvent: (event) => received.push(event),
      onStatusChange: () => {},
    });
    subscriber.connect();
    const source = (subscriber as any).eventSource as MockEventSource;
    const types = ["build.queued", "build.started", "build.ready", "build.failed", "build.cancelled", "task.updated", "verification.queued", "verification.started", "verification.completed", "verification.failed", "verification.cancelled", "autopilot.updated", "publication.updated"] as const;
    types.forEach((type, index) => source.emitNamedEvent(type, {
      schema_version: "1", event_id: `build-${index}`, run_id: "run-build",
      run_seq: index + 1, type, occurred_at: new Date().toISOString(), payload: {},
    }));
    expect(received.map((event) => event.type)).toEqual(types);
    expect(subscriber.getCursor()).toBe(13);
    subscriber.disconnect();
  });

});

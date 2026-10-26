import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OfficeProvider, useOffice } from "../context/OfficeContext";
import { api } from "../api/client";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import type { EventEnvelope, RunSnapshotResponse } from "../types";

const subscription = vi.hoisted(() => ({ onEvent: null as null | ((event: EventEnvelope) => void) }));
vi.mock("@daftar/office-scene", () => ({
  OfficeEventAdapter: { reconcileFromSnapshot: () => ({}), applyEvent: () => ({}) },
}));
vi.mock("../context/ProjectContext", () => {
  const state = { agents: [], currentProject: { id: "project" }, previewMode: false, isBackendAvailable: true };
  return { useProjects: () => state };
});
vi.mock("../api/events", () => ({
  RunEventSubscriber: class {
    constructor(private options: { onEvent: (event: EventEnvelope) => void; onStatusChange: (status: string) => void }) {
      subscription.onEvent = options.onEvent;
    }
    connect() { this.options.onStatusChange("connected"); }
    disconnect() {}
  },
}));

const queued: RunSnapshotResponse = { ...FIXTURE_RUN_SNAPSHOT, run: { ...FIXTURE_RUN_SNAPSHOT.run, state: "QUEUED", next_seq: 1 } };
const review: RunSnapshotResponse = { ...queued, run: { ...queued.run, state: "AWAITING_APPROVAL", next_seq: 10 } };

function Harness() {
  const { runSnapshot, setSnapshot, setActiveRunId } = useOffice();
  return <><button onClick={() => { setSnapshot(queued); setActiveRunId(queued.run.id); }}>Start</button><p>{runSnapshot?.run.state}</p></>;
}

function event(seq: number): EventEnvelope {
  return { event_id: `event-${seq}`, run_id: queued.run.id, run_seq: seq, type: "run.state_changed", occurred_at: new Date().toISOString(), payload: { state: "AWAITING_APPROVAL" } } as EventEnvelope;
}

describe("Live mission snapshot", () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it("refreshes persisted plan and status after a live state event", async () => {
    const getRun = vi.spyOn(api, "getRun").mockResolvedValue(queued);
    render(<OfficeProvider><Harness /></OfficeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(getRun).toHaveBeenCalledTimes(1));
    getRun.mockResolvedValue(review);
    act(() => subscription.onEvent?.(event(2)));
    expect(await screen.findByText("AWAITING_APPROVAL")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(screen.getByText("AWAITING_APPROVAL")).toBeVisible();
  });

  it("ignores an older refresh that finishes after a newer state", async () => {
    const getRun = vi.spyOn(api, "getRun").mockResolvedValue(queued);
    render(<OfficeProvider><Harness /></OfficeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(getRun).toHaveBeenCalledTimes(1));
    let resolveOld!: (value: RunSnapshotResponse) => void;
    getRun.mockImplementationOnce(() => new Promise((resolve) => { resolveOld = resolve; }));
    act(() => subscription.onEvent?.(event(2)));
    await waitFor(() => expect(getRun).toHaveBeenCalledTimes(2));
    getRun.mockResolvedValue(review);
    act(() => subscription.onEvent?.(event(3)));
    expect(await screen.findByText("AWAITING_APPROVAL")).toBeVisible();
    await act(async () => resolveOld(queued));
    expect(screen.getByText("AWAITING_APPROVAL")).toBeVisible();
  });
});

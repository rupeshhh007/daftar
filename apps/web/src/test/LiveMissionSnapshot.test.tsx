import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OfficeProvider, useOffice } from "../context/OfficeContext";
import { api } from "../api/client";
import { FIXTURE_AGENTS, FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import type { EventEnvelope, RunSnapshotResponse } from "../types";
import { OfficeEventAdapter } from "@daftar/office-scene/adapter";

const subscription = vi.hoisted(() => ({ onEvent: null as null | ((event: EventEnvelope) => void), connect: vi.fn(), disconnect: vi.fn(), cursors: [] as number[] }));
vi.mock("@daftar/office-scene/adapter", () => ({
  OfficeEventAdapter: { reconcileFromSnapshot: vi.fn(() => ({})), applyEvent: vi.fn(() => ({})) },
}));
vi.mock("../context/ProjectContext", () => {
  const state = { agents: [], currentProject: { id: "project" }, previewMode: false, isBackendAvailable: true };
  return { useProjects: () => state };
});
vi.mock("../api/events", () => ({
  RunEventSubscriber: class {
    constructor(private options: { onEvent: (event: EventEnvelope) => void; onStatusChange: (status: string) => void; initialSeq?: number }) {
      subscription.onEvent = options.onEvent;
      subscription.cursors.push(options.initialSeq ?? 0);
    }
    connect() { subscription.connect(); this.options.onStatusChange("connected"); }
    disconnect() { subscription.disconnect(); }
  },
}));

const queued: RunSnapshotResponse = { ...FIXTURE_RUN_SNAPSHOT, run: { ...FIXTURE_RUN_SNAPSHOT.run, state: "QUEUED", next_seq: 1 } };
const review: RunSnapshotResponse = { ...queued, run: { ...queued.run, state: "AWAITING_APPROVAL", next_seq: 10 } };

function Harness() {
  const { runSnapshot, setSnapshot, setActiveRunId, connectionStatus } = useOffice();
  return <><button onClick={() => { setSnapshot(queued); setActiveRunId(queued.run.id); }}>Start</button><p>{runSnapshot?.run.state}</p><output>{connectionStatus}</output></>;
}
function MotionPreference() {
  const { reducedMotion, toggleReducedMotion } = useOffice();
  return <button aria-pressed={reducedMotion} onClick={toggleReducedMotion}>Motion preference fixture</button>;
}

function event(seq: number): EventEnvelope {
  return { event_id: `event-${seq}`, run_id: queued.run.id, run_seq: seq, type: "run.state_changed", occurred_at: new Date().toISOString(), payload: { state: "AWAITING_APPROVAL" } } as EventEnvelope;
}

describe("Live mission snapshot", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    subscription.connect.mockClear(); subscription.disconnect.mockClear(); subscription.onEvent = null; subscription.cursors = [];
    const preferences = new Map<string, string>();
    Object.defineProperty(window, "localStorage", { configurable: true, value: {
      getItem: (key: string) => preferences.get(key) ?? null,
      setItem: (key: string, value: string) => preferences.set(key, value),
      removeItem: (key: string) => preferences.delete(key),
    } });
    vi.spyOn(api, "getAgents").mockResolvedValue({ project_id: "project", agents: [] });
    vi.spyOn(api, "listRuns").mockResolvedValue({ project_id: "project", items: [] });
  });
  it("retains an explicit reduced-motion preference after reopening the office", () => {
    const view = render(<OfficeProvider live={false}><MotionPreference /></OfficeProvider>);
    const toggle = screen.getByRole("button", { name: "Motion preference fixture" });
    expect(toggle).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    view.unmount();
    render(<OfficeProvider live={false}><MotionPreference /></OfficeProvider>);
    expect(screen.getByRole("button")).toHaveAttribute("aria-pressed", "true");
  });

  it("releases Office streams and polling on chat-only screens and reconnects on return", async () => {
    vi.spyOn(api, "getRun").mockResolvedValue(queued);
    const view = render(<OfficeProvider live={false}><Harness /></OfficeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    expect(subscription.connect).not.toHaveBeenCalled();
    expect(api.getAgents).not.toHaveBeenCalled();
    expect(api.listRuns).not.toHaveBeenCalled();
    view.rerender(<OfficeProvider live><Harness /></OfficeProvider>);
    await waitFor(() => expect(subscription.connect).toHaveBeenCalledTimes(1));
    view.rerender(<OfficeProvider live={false}><Harness /></OfficeProvider>);
    expect(subscription.disconnect).toHaveBeenCalledTimes(1);
    view.rerender(<OfficeProvider live><Harness /></OfficeProvider>);
    await waitFor(() => expect(subscription.connect).toHaveBeenCalledTimes(2));
  });

  it("releases hidden-tab connections and resumes from the last applied event", async () => {
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    vi.spyOn(api, "getRun").mockResolvedValue(queued);
    render(<OfficeProvider><Harness /></OfficeProvider>);
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    await waitFor(() => expect(subscription.connect).toHaveBeenCalledTimes(1));
    act(() => subscription.onEvent?.(event(2)));
    visibility.mockReturnValue("hidden");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(subscription.disconnect).toHaveBeenCalledTimes(1);
    visibility.mockReturnValue("visible");
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    await waitFor(() => expect(subscription.connect).toHaveBeenCalledTimes(2));
    expect(subscription.cursors).toEqual([0, 2]);
  });

  it("refreshes the authoritative roster on worker events and while no events arrive", async () => {
    vi.mocked(api.getAgents).mockResolvedValue({ project_id: "project", agents: [FIXTURE_AGENTS[0]] });
    vi.useFakeTimers();
    const view = render(<OfficeProvider><Harness /></OfficeProvider>);
    try {
      await act(async () => { await Promise.resolve(); });
      expect(api.getAgents).toHaveBeenCalledTimes(1);
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(api.getAgents).toHaveBeenCalledTimes(2);
      const refreshed = { ...event(3), type: "verification.started" as const };
      vi.spyOn(api, "getRun").mockResolvedValue(queued);
      fireEvent.click(screen.getByRole("button", { name: "Start" }));
      await act(async () => { subscription.onEvent?.(refreshed); });
      expect(api.getAgents).toHaveBeenCalledTimes(3);
      expect(OfficeEventAdapter.reconcileFromSnapshot).toHaveBeenCalled();
      view.unmount();
      await act(async () => { await vi.advanceTimersByTimeAsync(10000); });
      expect(api.getAgents).toHaveBeenCalledTimes(3);
    } finally {
      view.unmount();
      vi.useRealTimers();
    }
  });

  it("recovers connectivity after a transient roster error", async () => {
    vi.useFakeTimers();
    vi.mocked(api.getAgents).mockRejectedValueOnce(new Error("Temporarily unavailable"));
    const view = render(<OfficeProvider><Harness /></OfficeProvider>);
    try {
      await act(async () => { await Promise.resolve(); });
      expect(screen.getByRole("status")).toHaveTextContent("disconnected");
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByRole("status")).toHaveTextContent("connected");
    } finally {
      view.unmount();
      vi.useRealTimers();
    }
  });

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

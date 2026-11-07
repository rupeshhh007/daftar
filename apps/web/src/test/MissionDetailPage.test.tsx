import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissionDetailPage } from "../pages/MissionDetailPage";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { api } from "../api/client";
import type { RunSnapshotResponse } from "../types";

const state = vi.hoisted(() => ({ enabled: false, projectId: "", snapshot: null as RunSnapshotResponse | null, setSnapshot: vi.fn(), setActiveRunId: vi.fn() }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ enabled: state.enabled }) }));
vi.mock("../context/OfficeContext", () => ({ useOffice: () => ({ runSnapshot: state.snapshot, setSnapshot: state.setSnapshot, setActiveRunId: state.setActiveRunId }) }));
vi.mock("../context/ProjectContext", () => ({ useProjects: () => ({ currentProject: state.projectId ? { id: state.projectId } : null, previewMode: false, enablePreviewMode: vi.fn(), disablePreviewMode: vi.fn() }) }));
vi.mock("../components/ApprovalPanel", () => ({ ApprovalPanel: () => null }));
vi.mock("../components/PlanSummary", () => ({ PlanSummary: () => <p>Loaded plan fixture</p> }));
vi.mock("../components/LiveActivityTimeline", () => ({ LiveActivityTimeline: () => null }));
vi.mock("../components/MissionAutopilot", () => ({ MissionAutopilot: () => <button>Start mission fixture</button> }));
vi.mock("../components/MissionTaskProgress", () => ({ MissionTaskProgress: ({ reviewOnly }: { reviewOnly?: boolean }) => <p>{reviewOnly ? "Review evidence fixture" : "Task progress fixture"}</p> }));
function view(hash = "") { return <MemoryRouter initialEntries={[`/app/projects/${FIXTURE_RUN_SNAPSHOT.run.project_id}/missions/${FIXTURE_RUN_SNAPSHOT.run.id}${hash}`]}><Routes><Route path="/app/projects/:projectId/missions/:runId" element={<MissionDetailPage />} /></Routes></MemoryRouter>; }

describe("Mission initialization", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); state.projectId = ""; state.snapshot = null; state.enabled = false;
    state.setSnapshot.mockImplementation((value: RunSnapshotResponse) => { state.snapshot = value; });
    vi.spyOn(api, "getRun").mockResolvedValue(FIXTURE_RUN_SNAPSHOT);
  });
  it("reloads and restores the mission after project initialization clears office state", async () => {
    const { rerender } = render(view());
    expect(await screen.findByText("Loaded plan fixture")).toBeVisible();
    state.projectId = FIXTURE_RUN_SNAPSHOT.run.project_id; state.snapshot = null;
    rerender(view());
    await waitFor(() => expect(api.getRun).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Loaded plan fixture")).toBeVisible();
    expect(screen.queryByText("No plan yet")).not.toBeInTheDocument();
    expect(state.setActiveRunId).toHaveBeenLastCalledWith(FIXTURE_RUN_SNAPSHOT.run.id);
  });
  it("opens human review from its durable URL and lets the owner return to tasks", async () => {
    state.enabled = true;
    render(view("#review"));
    expect(await screen.findByText("Review evidence fixture")).toBeVisible();
    expect(screen.getByRole("tab", { name: "Review" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Tasks" }));
    expect(await screen.findByText("Task progress fixture")).toBeVisible();
    expect(screen.getByRole("tab", { name: "Tasks" })).toHaveAttribute("aria-selected", "true");
  });
  it("keeps one execution entry point after team plan approval", async () => {
    state.enabled = true;
    vi.mocked(api.getRun).mockResolvedValue({ ...FIXTURE_RUN_SNAPSHOT, run: { ...FIXTURE_RUN_SNAPSHOT.run, state: "PLAN_APPROVED" }, pending_approval: null });
    render(view());
    expect(await screen.findByRole("button", { name: "Start mission fixture" })).toBeVisible();
    expect(screen.queryByRole("link", { name: /Build this plan/ })).not.toBeInTheDocument();
    expect(screen.queryByText("Plan approved")).not.toBeInTheDocument();
  });
  it("rejects a mission from a different project instead of attaching it to this office", async () => {
    state.setActiveRunId.mockClear(); state.setSnapshot.mockClear();
    vi.mocked(api.getRun).mockResolvedValue({ ...FIXTURE_RUN_SNAPSHOT, run: { ...FIXTURE_RUN_SNAPSHOT.run, project_id: "another-project" } });
    render(view());
    expect(await screen.findByRole("alert")).toHaveTextContent("This mission belongs to a different project");
    expect(screen.queryByText("Loaded plan fixture")).not.toBeInTheDocument();
    expect(state.setActiveRunId).not.toHaveBeenCalled();
    expect(state.setSnapshot).not.toHaveBeenCalled();
  });
});

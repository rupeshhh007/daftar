import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissionDetailPage } from "../pages/MissionDetailPage";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { api } from "../api/client";
import type { RunSnapshotResponse } from "../types";

const state = vi.hoisted(() => ({ projectId: "", snapshot: null as RunSnapshotResponse | null, setSnapshot: vi.fn(), setActiveRunId: vi.fn() }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ enabled: false }) }));
vi.mock("../context/OfficeContext", () => ({ useOffice: () => ({ runSnapshot: state.snapshot, setSnapshot: state.setSnapshot, setActiveRunId: state.setActiveRunId }) }));
vi.mock("../context/ProjectContext", () => ({ useProjects: () => ({ currentProject: state.projectId ? { id: state.projectId } : null, previewMode: false, enablePreviewMode: vi.fn(), disablePreviewMode: vi.fn() }) }));
vi.mock("../components/ApprovalPanel", () => ({ ApprovalPanel: () => null }));
vi.mock("../components/PlanSummary", () => ({ PlanSummary: () => <p>Loaded plan fixture</p> }));
vi.mock("../components/LiveActivityTimeline", () => ({ LiveActivityTimeline: () => null }));
function view() { return <MemoryRouter initialEntries={[`/app/projects/project-1/missions/${FIXTURE_RUN_SNAPSHOT.run.id}`]}><Routes><Route path="/app/projects/:projectId/missions/:runId" element={<MissionDetailPage />} /></Routes></MemoryRouter>; }

describe("Mission initialization", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); state.projectId = ""; state.snapshot = null;
    state.setSnapshot.mockImplementation((value: RunSnapshotResponse) => { state.snapshot = value; });
    vi.spyOn(api, "getRun").mockResolvedValue(FIXTURE_RUN_SNAPSHOT);
  });
  it("reloads and restores the mission after project initialization clears office state", async () => {
    const { rerender } = render(view());
    expect(await screen.findByText("Loaded plan fixture")).toBeVisible();
    state.projectId = "project-1"; state.snapshot = null;
    rerender(view());
    await waitFor(() => expect(api.getRun).toHaveBeenCalledTimes(2));
    expect(await screen.findByText("Loaded plan fixture")).toBeVisible();
    expect(screen.queryByText("No plan yet")).not.toBeInTheDocument();
    expect(state.setActiveRunId).toHaveBeenLastCalledWith(FIXTURE_RUN_SNAPSHOT.run.id);
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissionTaskProgress } from "../components/MissionTaskProgress";
import { teamBuildApi, type PlanTaskProgress } from "../api/teamBuildClient";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import type { EventEnvelope } from "../types";
import { taskCollaborationApi } from "../api/taskCollaborationClient";

const state = vi.hoisted(() => ({ role: "owner", events: [] as EventEnvelope[] }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ enabled: true, workspace: { id: "workspace", role: state.role } }) }));
vi.mock("../context/OfficeContext", () => ({ useOffice: () => ({ events: state.events }) }));
const plan = { ...FIXTURE_RUN_SNAPSHOT.current_plan!, tasks: [{ ...FIXTURE_RUN_SNAPSHOT.current_plan!.tasks[0], acceptance_criteria: ["Chart remains readable"] }] };
const progress: PlanTaskProgress = { plan_id: plan.id, build_id: "build-1", build_state: "REVIEW", tasks: [{ task_id: plan.tasks[0].id, criteria: [{ index: 0, status: "PROPOSED", files: ["src/chart.tsx"], note: "Layout changed", revision: 0 }] }] };
const verified: PlanTaskProgress = { ...progress, tasks: [{ ...progress.tasks[0], criteria: [{ ...progress.tasks[0].criteria[0], status: "VERIFIED", revision: 1, evidence: "Checked responsive rendering in a browser" }] }] };
function view() { return <MemoryRouter><MissionTaskProgress plan={plan} missionId="mission-1" /></MemoryRouter>; }

describe("Mission task evidence", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); state.role = "owner"; state.events = [];
    vi.spyOn(teamBuildApi, "progress").mockResolvedValue(progress);
    vi.spyOn(teamBuildApi, "review").mockResolvedValue(verified);
    vi.spyOn(taskCollaborationApi, "plan").mockResolvedValue({ plan_id: plan.id, members: [], assignments: [] });
  });
  it("keeps proposed work unticked and saves an explicit review with evidence", async () => {
    render(view());
    const checkbox = await screen.findByRole("checkbox", { name: "Verify: Chart remains readable" });
    expect(checkbox).not.toBeChecked();
    expect(screen.getByText("Proposed")).toBeVisible();
    expect(screen.getByText("Layout changed")).not.toBeVisible();
    fireEvent.click(screen.getByText("Proposed"));
    expect(screen.getByText("Layout changed")).toBeVisible();
    fireEvent.click(checkbox);
    const submit = screen.getByRole("button", { name: "Save review" });
    expect(submit).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Verification evidence"), { target: { value: "Checked responsive rendering in a browser" } });
    fireEvent.click(submit);
    expect(await screen.findByRole("checkbox", { name: "Reopen: Chart remains readable" })).toBeChecked();
    expect(teamBuildApi.review).toHaveBeenCalledWith("build-1", plan.tasks[0].id, 0, { verified: true, evidence: "Checked responsive rendering in a browser", expected_revision: 0 });
    expect(screen.getByText("1/1 verified")).toBeVisible();
  });
  it("ticks agent-supported evidence with distinct provenance and permits reopening", async () => {
    vi.mocked(teamBuildApi.progress).mockResolvedValue({ ...progress, tasks: [{ ...progress.tasks[0], criteria: [{ ...progress.tasks[0].criteria[0], status: "REVIEWED", agent_review_id: "agent-review-1", evidence: "Inspected changed implementation and passing checks" }] }] });
    render(view());
    const checkbox = await screen.findByRole("checkbox", { name: "Reopen: Chart remains readable" });
    expect(checkbox).toBeChecked();
    expect(screen.getByText("1/1 reviewed")).toBeVisible();
    expect(screen.getByText("Reviewed by agent")).toBeVisible();
    fireEvent.click(checkbox);
    fireEvent.change(screen.getByLabelText("Reason for reopening"), { target: { value: "The reviewed change misses a required behavior" } });
    fireEvent.click(screen.getByRole("button", { name: "Save review" }));
    await waitFor(() => expect(teamBuildApi.review).toHaveBeenCalledWith("build-1", plan.tasks[0].id, 0, expect.objectContaining({ verified: false })));
  });
  it("does not offer owner verification to a member", async () => {
    state.role = "member"; render(view());
    expect(await screen.findByRole("checkbox")).toBeDisabled();
    expect(screen.getByRole("link", { name: "Review patch →" })).toHaveAttribute("href", expect.stringContaining("/app/build/build-1"));
  });
  it("refreshes progress on a real task event in another surface", async () => {
    const { rerender } = render(view());
    expect(await screen.findByRole("checkbox")).not.toBeChecked();
    vi.mocked(teamBuildApi.progress).mockResolvedValue(verified);
    act(() => { state.events = [{ event_id: "review-event", run_id: "mission-1", type: "task.updated" } as EventEnvelope]; });
    rerender(view());
    await waitFor(() => expect(screen.getByRole("checkbox")).toBeChecked());
  });
  it("shows a load failure and disables review until a successful refresh", async () => {
    vi.mocked(teamBuildApi.progress).mockRejectedValueOnce(new Error("Connection lost"));
    render(view());
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    fireEvent.click(screen.getByRole("button", { name: "Refresh progress" }));
    expect(await screen.findByRole("checkbox")).toBeEnabled();
  });
});

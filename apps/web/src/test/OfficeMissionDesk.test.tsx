import { act, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { OfficeMissionDesk, taskEvidence } from "../components/OfficeMissionDesk";
import { FIXTURE_PLAN, FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { teamBuildApi, type PlanTaskProgress } from "../api/teamBuildClient";
import { autopilotApi, type AutopilotStatus } from "../api/autopilotClient";

vi.mock("../api/teamBuildClient", () => ({ teamBuildApi: { progress: vi.fn() } }));
vi.mock("../api/autopilotClient", () => ({ autopilotApi: { status: vi.fn() } }));
vi.mock("../api/teamClient", () => ({ isTeamMode: () => true }));
const progress: PlanTaskProgress = { plan_id: FIXTURE_PLAN.id, build_id: "build", build_state: "REVIEW", tasks: FIXTURE_PLAN.tasks.map(task => ({ task_id: task.id, criteria: task.acceptance_criteria.map((_, index) => ({ index, status: "PROPOSED", revision: 0 })) })) };
const status: AutopilotStatus = { configured: true, worker_online: true, execution_backend: "vercel", latest: null };
function desk(props: Partial<Parameters<typeof OfficeMissionDesk>[0]> = {}) {
  return <MemoryRouter><OfficeMissionDesk snapshot={FIXTURE_RUN_SNAPSHOT} projectId="project" connected {...props} /></MemoryRouter>;
}
beforeEach(() => {
  vi.mocked(teamBuildApi.progress).mockResolvedValue(progress);
  vi.mocked(autopilotApi.status).mockResolvedValue(status);
});
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

it("uses acceptance evidence, never proposal state, to tick tasks", async () => {
  const view = render(desk());
  await screen.findAllByText("Proposed");
  expect(screen.getAllByRole("link", { name: /Not completed/ })[0]).toHaveAttribute("href", `/app/projects/project/missions/${FIXTURE_RUN_SNAPSHOT.run.id}#tasks`);
  expect(screen.getAllByLabelText("Not completed")).toHaveLength(3);
  expect(screen.getByRole("link", { name: /Review plan/ })).toHaveAttribute("href", `/app/projects/project/missions/${FIXTURE_RUN_SNAPSHOT.run.id}`);
  view.unmount();
  vi.mocked(teamBuildApi.progress).mockResolvedValue({ ...progress, tasks: progress.tasks.map(task => ({ ...task, criteria: task.criteria.map(c => ({ ...c, status: "REVIEWED" })) })) });
  render(desk());
  await waitFor(() => expect(screen.getAllByLabelText("Reviewed")).toHaveLength(3));
  expect(screen.queryByLabelText("Verified")).not.toBeInTheDocument();
});
it("requires every distinct criterion and distinguishes human verification", () => {
  const criteria = progress.tasks[0].criteria.map(c => ({ ...c, status: "REVIEWED" as const }));
  expect(taskEvidence(criteria, 3)).toBe("Reviewed");
  expect(taskEvidence(criteria.slice(0, 2), 3)).toBe("Pending");
  expect(taskEvidence([criteria[0], criteria[0], criteria[0]], 3)).toBe("Pending");
  expect(taskEvidence(criteria.map(c => ({ ...c, status: "VERIFIED" })), 3)).toBe("Verified");
});
it("filters the mission desk by the selected agent role", async () => {
  render(desk({ role: "ENGINEER" }));
  expect(screen.queryByText(FIXTURE_PLAN.tasks[0].title)).not.toBeInTheDocument();
  expect(screen.getByText(FIXTURE_PLAN.tasks[1].title)).toBeInTheDocument();
  await screen.findAllByText("Proposed");
});
it("keeps sample scenes explicit and makes no live progress requests", () => {
  render(desk({ preview: true }));
  expect(screen.getByRole("status")).toHaveTextContent("Sample mission");
  expect(screen.getByRole("link", { name: /All missions/ })).toHaveAttribute("href", "/app/projects/project?preview=true#missions");
  expect(screen.getByRole("link", { name: /Review plan/ })).toHaveAttribute("href", `/app/projects/project/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?preview=true`);
  expect(teamBuildApi.progress).not.toHaveBeenCalled();
  expect(autopilotApi.status).not.toHaveBeenCalled();
});
it("clears completion claims on disconnect and stops polling", async () => {
  vi.mocked(teamBuildApi.progress).mockResolvedValue({ ...progress, tasks: progress.tasks.map(task => ({ ...task, criteria: task.criteria.map(c => ({ ...c, status: "REVIEWED" })) })) });
  const view = render(desk());
  await screen.findAllByLabelText("Reviewed");
  view.rerender(desk({ connected: false }));
  expect(screen.getByRole("status")).toHaveTextContent("Connection lost");
  expect(screen.queryByLabelText("Reviewed")).not.toBeInTheDocument();
});
it("rejects a late response from a previously selected mission", async () => {
  let finish!: (value: PlanTaskProgress) => void;
  vi.mocked(teamBuildApi.progress).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(desk());
  view.rerender(desk({ snapshot: { ...FIXTURE_RUN_SNAPSHOT, current_plan: { ...FIXTURE_PLAN, id: "new-plan", tasks: [] } } }));
  await act(async () => finish(progress));
  expect(screen.queryByText(FIXTURE_PLAN.tasks[0].title)).not.toBeInTheDocument();
  expect(screen.queryByLabelText("Mission stages")).not.toBeInTheDocument();
});
it("provides an honest empty state and a mission entry point", () => {
  render(desk({ snapshot: null }));
  expect(screen.getByText("No mission selected")).toBeInTheDocument();
  expect(screen.getByRole("link", { name: /Choose a mission/ })).toHaveAttribute("href", "/app/projects/project#missions");
});
it("uses a short first-line title before planning replaces the raw request", () => {
  render(desk({ snapshot: { ...FIXTURE_RUN_SNAPSHOT, run: { ...FIXTURE_RUN_SNAPSHOT.run, title: null, request_text: "## Portfolio local checks\n\nVery long mission instructions should stay in the mission." } } }));
  expect(screen.getByRole("heading", { name: "Portfolio local checks" })).toBeVisible();
  expect(screen.queryByText(/Very long mission instructions/)).not.toBeInTheDocument();
});
it("requires successful checks and a completed passing review before the final decision handoff", async () => {
  const latest: NonNullable<AutopilotStatus["latest"]> = {
    id: "auto", plan_id: FIXTURE_PLAN.id, created_at: "2026-10-30T12:00:00Z", execution_backend: "vercel",
    max_attempts: 2, parallel_tasks: true, state: "REVIEW", phase: "Review fixture",
    attempts: [{ build_id: "build", build_state: "REVIEW", iteration: 1, verification_id: "check", verification_state: "FAILED", review: { id: "review", state: "COMPLETED", error_message: null, assessment: { verdict: "PASS", summary: "Fixture", findings: [], remaining_requirements: [] } } }],
  };
  vi.mocked(autopilotApi.status).mockResolvedValue({ ...status, latest });
  const snapshot = { ...FIXTURE_RUN_SNAPSHOT, pending_approval: null };
  const view = render(desk({ snapshot }));
  await screen.findByText("Review pending");
  expect(screen.getByRole("link", { name: /Inspect failed checks/ })).toHaveAttribute("href", `/app/projects/project/missions/${FIXTURE_RUN_SNAPSHOT.run.id}`);
  expect(screen.queryByRole("link", { name: /Review changes/ })).not.toBeInTheDocument();
  view.unmount();
  vi.mocked(autopilotApi.status).mockResolvedValue({ ...status, latest: { ...latest, attempts: [{ ...latest.attempts[0], verification_state: "PASSED" }] } });
  render(desk({ snapshot }));
  expect(await screen.findByRole("link", { name: /Review changes/ })).toHaveAttribute("href", `/app/projects/project/missions/${FIXTURE_RUN_SNAPSHOT.run.id}?work=changes`);
  expect(screen.getByText("Checks and review passed")).toBeVisible();
});
it("links waiting human input directly to the mission Review tab", async () => {
  vi.mocked(autopilotApi.status).mockResolvedValue({ ...status, latest: {
    id: "auto", plan_id: FIXTURE_PLAN.id, created_at: "2026-11-07T12:00:00Z", execution_backend: "vercel",
    max_attempts: 1, parallel_tasks: false, state: "NEEDS_INPUT", phase: "Owner observation required",
    attempts: [{ build_id: "build", build_state: "REVIEW", iteration: 1, verification_id: "check", verification_state: "PASSED", review: { id: "review", state: "COMPLETED", error_message: null, assessment: { verdict: "NEEDS_INPUT", summary: "Fixture input", findings: [], remaining_requirements: ["Observe keyboard focus"] } } }],
  } });
  render(desk({ snapshot: { ...FIXTURE_RUN_SNAPSHOT, pending_approval: null } }));
  expect(await screen.findByRole("link", { name: /Review requested input/ })).toHaveAttribute("href", `/app/projects/project/missions/${FIXTURE_RUN_SNAPSHOT.run.id}#review`);
});

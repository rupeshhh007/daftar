import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissionAutopilot } from "../components/MissionAutopilot";
import { teamBuildApi, type TeamBuild } from "../api/teamBuildClient";
import { autopilotApi, type Autopilot, type AutopilotStatus } from "../api/autopilotClient";

const state = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ workspace: { id: "workspace-1", role: state.role } }) }));
vi.mock("../components/VerificationPanel", () => ({ VerificationPanel: () => <div>Check evidence fixture</div> }));
vi.mock("../components/DiffViewer", () => ({ DiffViewer: ({ diffText }: { diffText: string }) => <pre>{diffText}</pre> }));
const running: Autopilot = { parallel_tasks: true, execution_backend: "vercel", id: "auto-1", plan_id: "plan-1", state: "BUILDING", phase: "Generating attempt 1 of 2", max_attempts: 2, created_at: "2026-10-26T12:00:00Z", attempts: [{ build_id: "build-1", iteration: 1, build_state: "GENERATING", verification_id: null, verification_state: null }] };
const ready: AutopilotStatus = { execution_backend: "vercel", configured: true, worker_online: true, latest: null };
function view() { return <MemoryRouter><MissionAutopilot planId="plan-1" missionId="mission-1" /></MemoryRouter>; }

describe("Mission autopilot", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); state.role = "owner";
    vi.spyOn(autopilotApi, "status").mockResolvedValue(ready);
    vi.spyOn(autopilotApi, "start").mockResolvedValue(running);
    vi.spyOn(autopilotApi, "stop").mockResolvedValue({ ...running, state: "CANCELLED", phase: "Mission stopped" });
  });
  it("shows the fix for repository setup and hides work sections before a first attempt", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({
      ...ready, configured: false, setup_blocker: "repository",
    });
    render(<MemoryRouter><MissionAutopilot planId="plan-1" missionId="mission-1" repositoryPath="/app/projects/project-1#files" /></MemoryRouter>);
    const files = await screen.findByRole("link", { name: "Open Project Files" });
    expect(files).toHaveAttribute("href", "/app/projects/project-1#files");
    expect(screen.getByRole("button", { name: /^Start$/ })).toBeDisabled();
    expect(screen.queryByRole("group", { name: "Work sections" })).not.toBeInTheDocument();
  });
  it("refreshes the worker status without launching a mission", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValueOnce({ ...ready, worker_online: false });
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: "Refresh availability" }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Start$/ })).toBeEnabled());
    expect(autopilotApi.start).not.toHaveBeenCalled();
  });
  it("resumes an explicitly chosen retained patch and retries a lost response with the same key", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, retained_build: {
      id: "retained-1", plan_id: "plan-1", project_id: "project-1", state: "REVIEW",
      created_at: "2026-11-04T12:00:00Z",
    } });
    const resume = vi.spyOn(autopilotApi, "resume").mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(running);
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: "Use retained patch" }));
    expect(screen.getByRole("heading", { name: "Resume retained patch" })).toBeVisible();
    expect(screen.getByText(/without regenerating it/)).toBeVisible();
    expect(resume).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    await waitFor(() => expect(resume).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Start mission" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    await waitFor(() => expect(resume).toHaveBeenCalledTimes(2));
    expect(resume.mock.calls[1]).toEqual(resume.mock.calls[0]);
    expect(resume).toHaveBeenCalledWith("retained-1", expect.any(String), 2, "chatgpt_plan", "vercel", true, undefined);
    expect(autopilotApi.start).not.toHaveBeenCalled();
  });
  it("does not launch on navigation and requires consent before starting", async () => {
    render(view());
    const start = await screen.findByRole("button", { name: /^Start$/ });
    await waitFor(() => expect(start).toBeEnabled());
    expect(autopilotApi.start).not.toHaveBeenCalled();
    fireEvent.click(start);
    expect(screen.getByRole("button", { name: "Start mission" })).toBeDisabled();
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, latest: running });
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    expect(await screen.findByText("Generating attempt 1 of 2")).toBeVisible();
    expect(autopilotApi.start).toHaveBeenCalledWith("plan-1", expect.any(String), 2, "chatgpt_plan", "vercel", true, undefined);
    expect(screen.getByRole("button", { name: "Attempt 1" })).toHaveAttribute("aria-pressed", "true");
  });
  it("keeps a pending launch response when the window regains focus", async () => {
    let finish!: (result: Autopilot) => void;
    vi.mocked(autopilotApi.start).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    render(view());
    await waitFor(() => expect(screen.getByRole("button", { name: "Start" })).toBeEnabled());
    fireEvent.click(screen.getByRole("button", { name: "Start" }));
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    fireEvent.focus(window);
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, latest: running });
    await act(async () => finish(running));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(autopilotApi.start).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Generating attempt 1 of 2")).toBeVisible();
  });
  it("opens the human review surface when the reviewer requests input", async () => {
    const onOpenReview = vi.fn();
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, latest: { ...running, state: "NEEDS_INPUT",
      attempts: [{ ...running.attempts[0], build_state: "REVIEW", verification_state: "PASSED", review: {
        id: "review-1", state: "COMPLETED", error_message: null, assessment: { verdict: "NEEDS_INPUT",
          summary: "The keyboard behavior requires owner evidence", findings: [], criteria: [],
          remaining_requirements: ["Record the observed keyboard behavior"] },
      } }],
    } });
    render(<MemoryRouter><MissionAutopilot planId="plan-1" missionId="mission-1" onOpenReview={onOpenReview} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Review requested input" }));
    expect(onOpenReview).toHaveBeenCalledOnce();
  });
  it("opens retained changes and switches attempts inside the mission", async () => {
    const finished = { ...running, state: "NEEDS_INPUT" as const, phase: "Review required", attempts: [1, 2].map(iteration => ({ build_id: `build-${iteration}`, iteration, build_state: "REVIEW", verification_id: null, verification_state: null })) };
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, latest: finished });
    vi.spyOn(teamBuildApi, "get").mockImplementation(async id => ({ patch: `Explicit diff fixture ${id}` }) as TeamBuild);
    render(view());
    await screen.findByText("Review required");
    expect(document.querySelector(".autopilot-cover")).toBeNull();
    expect(teamBuildApi.get).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /Changes/ }));
    expect(await screen.findByText("Explicit diff fixture build-2")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Attempt 1" }));
    expect(await screen.findByText("Explicit diff fixture build-1")).toBeVisible();
    expect(screen.getByRole("button", { name: "Attempt 1" })).toHaveAttribute("aria-pressed", "true");
  });

  it("opens the diff immediately when arriving from the Office review link", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({
      ...ready,
      latest: { ...running, state: "REVIEW", attempts: [{ ...running.attempts[0], build_state: "REVIEW" }] },
    });
    vi.spyOn(teamBuildApi, "get").mockResolvedValue({ patch: "Retained diff fixture" } as TeamBuild);
    render(<MemoryRouter><MissionAutopilot planId="plan-1" missionId="mission-1" initialView="changes" /></MemoryRouter>);
    expect(await screen.findByText("Retained diff fixture")).toBeVisible();
    expect(screen.getByRole("button", { name: /Changes/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("discloses both providers and resets consent after closing launch settings", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({
      ...ready, provider_id: "chatgpt_plan", reviewer_provider_id: "claude_subscription",
    });
    render(view());
    const start = await screen.findByRole("button", { name: "Start" });
    fireEvent.click(start);
    const settings = screen.getByRole("region", { name: "Mission settings" });
    expect(settings).toHaveTextContent("OpenAI (ChatGPT) for generation");
    expect(settings).toHaveTextContent("Anthropic (Claude) for independent review");
    expect(settings).toHaveTextContent("Vercel receives filtered files");
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Close launch settings" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    fireEvent.click(start);
    expect(screen.getByRole("button", { name: "Start mission" })).toBeDisabled();
    expect(autopilotApi.start).not.toHaveBeenCalled();
  });
  it("names Google and binds the approved destination when using Gemini", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, provider_id: "gemini_subscription" });
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: /^Start$/ }));
    expect(screen.getByText(/Google \(Gemini\)/)).toBeVisible();
    expect(screen.queryByText(/to OpenAI for changes/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    await waitFor(() => expect(autopilotApi.start).toHaveBeenCalledWith(
      "plan-1", expect.any(String), 2, "gemini_subscription", "vercel", true, undefined,
    ));
  });
  it("shows and binds local Docker before starting", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, execution_backend: "local_docker" });
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: /^Start$/ }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Docker on this Mac");
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    await waitFor(() => expect(autopilotApi.start).toHaveBeenCalledWith("plan-1", expect.any(String), 2, "chatgpt_plan", "local_docker", true, undefined));
  });
  it("lets the owner stop active work", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, latest: running });
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: "Stop" }));
    await waitFor(() => expect(autopilotApi.stop).toHaveBeenCalledWith("plan-1", "auto-1"));
  });
  it("does not expose start controls to members", async () => {
    state.role = "member";
    render(view());
    await screen.findByText("Ready");
    expect(screen.queryByRole("button", { name: /^Start$/ })).not.toBeInTheDocument();
  });
  it("reconnects after a temporary network failure without starting a mission", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(autopilotApi.status).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValue(ready);
      await act(async () => { render(view()); await Promise.resolve(); });
      expect(screen.getByRole("alert")).toHaveTextContent("Failed to fetch");
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByText("Ready")).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
      expect(autopilotApi.start).not.toHaveBeenCalled();
    } finally { vi.useRealTimers(); }
  });

  it("shows failures without pretending to continue in the background", async () => {
    vi.mocked(autopilotApi.status).mockRejectedValueOnce(new Error("Connection lost"));
    render(view());
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    expect(autopilotApi.start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh mission" }));
    expect(await screen.findByText("Ready")).toBeVisible();
  });
});

it("shows the independent reviewer findings for the selected attempt", async () => {
  vi.spyOn(autopilotApi, "status").mockResolvedValue({ ...ready, latest: { ...running, state: "NEEDS_INPUT", attempts: [{ ...running.attempts[0], review: { id: "review-1", state: "COMPLETED", error_message: null, assessment: { verdict: "REQUEST_CHANGES", summary: "The submitted implementation misses input validation", findings: [{ path: "src/index.ts", problem: "Invalid input is accepted without validation", requested_change: "Validate input before applying the operation" }], remaining_requirements: [] } } }] } });
  render(view());
  expect(await screen.findByText("The submitted implementation misses input validation")).toBeVisible();
  expect(screen.getByText("Validate input before applying the operation")).toBeVisible();
});

it("shows the reviewed delivery summary before the owner's final PR decision", async () => {
  vi.spyOn(autopilotApi, "status").mockResolvedValue({ ...ready, latest: { ...running, state: "REVIEW", phase: "Checks passed; ready for human and browser acceptance review", attempts: [{ ...running.attempts[0], build_state: "REVIEW", verification_state: "PASSED", review: { id: "review-1", state: "COMPLETED", error_message: null, assessment: { verdict: "PASS", summary: "Independent fixture review passed. Retained evidence fixture.", findings: [], remaining_requirements: [], criteria: [] } } }] } });
  vi.spyOn(teamBuildApi, "get").mockResolvedValue({ id: "build-1", summary: "Escaped the apostrophe while preserving the rendered wording.", changes: [{ path: "app/page.tsx", before: "old", after: "new" }] } as TeamBuild);
  render(view());
  expect(await screen.findByRole("region", { name: "Delivery summary" })).toHaveTextContent("Independent fixture review passed");
  expect(screen.queryByText("Escaped the apostrophe while preserving the rendered wording.")).not.toBeInTheDocument();
  expect(screen.getByText("app/page.tsx")).toBeVisible();
  expect(screen.getByRole("button", { name: "View GitHub publication" })).toBeVisible();
  expect(screen.getByRole("heading", { name: "Autopilot" }).parentElement).toHaveTextContent("Checks and review passed");
  expect(screen.queryByText("Checks passed; ready for human and browser acceptance review")).not.toBeInTheDocument();
  expect(screen.queryByRole("region", { name: "Independent review" })).not.toBeInTheDocument();
  expect(screen.getByText("Independent fixture review passed. Retained evidence fixture.")).not.toBeVisible();
  fireEvent.click(screen.getByText("Review details"));
  expect(screen.getByText("Independent fixture review passed. Retained evidence fixture.")).toBeVisible();
  expect(autopilotApi.start).not.toHaveBeenCalled();
});

it("retries only a failed reviewer without starting generation or execution again", async () => {
  state.role = "owner";
  const failed: Autopilot = { ...running, state: "NEEDS_INPUT", phase: "Review could not complete", attempts: [{ ...running.attempts[0], build_state: "REVIEW", verification_state: "PASSED", review: { id: "review-1", state: "FAILED", assessment: null, error_message: "Independent review could not complete" } }] };
  vi.spyOn(autopilotApi, "status").mockResolvedValue({ ...ready, latest: failed });
  const retry = vi.spyOn(autopilotApi, "retryReview").mockResolvedValue({ ...failed, state: "CHECKING" });
  const start = vi.spyOn(autopilotApi, "start").mockResolvedValue(running);
  start.mockClear();
  render(view());
  fireEvent.click(await screen.findByRole("button", { name: "Retry review" }));
  await waitFor(() => expect(retry).toHaveBeenCalledWith("plan-1", "auto-1"));
  expect(start).not.toHaveBeenCalled();
});

it("lets an owner request another evidence review without bypassing a verdict", async () => {
  const missing: Autopilot = { ...running, state: "NEEDS_INPUT", attempts: [{ ...running.attempts[0],
    review: { id: "review-1", state: "COMPLETED", error_message: null,
      assessment: { verdict: "NEEDS_INPUT", summary: "Exact command evidence is missing",
        criteria: [], findings: [], remaining_requirements: ["Supply the retained commands"] } } }] };
  vi.spyOn(autopilotApi, "status").mockResolvedValue({ ...ready, latest: missing });
  const retry = vi.spyOn(autopilotApi, "retryReview").mockResolvedValue({ ...missing, state: "CHECKING" });
  render(view());
  fireEvent.click(await screen.findByRole("button", { name: "Review again" }));
  await waitFor(() => expect(retry).toHaveBeenCalledWith("plan-1", "auto-1"));
  expect(screen.queryByRole("button", { name: "View GitHub publication" })).not.toBeInTheDocument();
});

it("shows the retained manager allocation and lets the owner reduce the request plan", async () => {
  vi.restoreAllMocks(); state.role = "owner";
  vi.spyOn(autopilotApi, "status").mockResolvedValue({ ...ready, resources: { engineering_tasks: 3, max_parallel_engineers: 1, allocation_source: "manager", rationale: "Keep related changes serial." } });
  vi.spyOn(autopilotApi, "start").mockResolvedValue(running);
  render(view());
  fireEvent.click(await screen.findByRole("button", { name: /^Start$/ }));
  expect(screen.getByLabelText("Mission resource plan")).toHaveTextContent("Engineering agents3");
  expect(screen.getByText("Keep related changes serial.")).toBeVisible();
  expect(screen.getByText(/Planned engineering requests: 6/)).toBeVisible();
  fireEvent.click(screen.getByRole("checkbox", { name: "Task specialists (up to 1 at once)" }));
  expect(screen.getByText(/One engineer handles the plan/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "1 attempt" }));
  fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
  fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
  await waitFor(() => expect(autopilotApi.start).toHaveBeenCalledWith("plan-1", expect.any(String), 1, "chatgpt_plan", "vercel", false, undefined));
});

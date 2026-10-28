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
const running: Autopilot = { id: "auto-1", plan_id: "plan-1", state: "BUILDING", phase: "Generating attempt 1 of 2", max_attempts: 2, created_at: "2026-10-26T12:00:00Z", attempts: [{ build_id: "build-1", iteration: 1, build_state: "GENERATING", verification_id: null, verification_state: null }] };
const ready: AutopilotStatus = { configured: true, worker_online: true, latest: null };
function view() { return <MemoryRouter><MissionAutopilot planId="plan-1" missionId="mission-1" /></MemoryRouter>; }

describe("Mission autopilot", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); state.role = "owner";
    vi.spyOn(autopilotApi, "status").mockResolvedValue(ready);
    vi.spyOn(autopilotApi, "start").mockResolvedValue(running);
    vi.spyOn(autopilotApi, "stop").mockResolvedValue({ ...running, state: "CANCELLED", phase: "Mission stopped" });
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
    expect(autopilotApi.start).toHaveBeenCalledWith("plan-1", expect.any(String), 2, "chatgpt_plan");
    expect(screen.getByRole("button", { name: "Attempt 1" })).toHaveAttribute("aria-pressed", "true");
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

  it("names Google and binds the approved destination when using Gemini", async () => {
    vi.mocked(autopilotApi.status).mockResolvedValue({ ...ready, provider_id: "gemini_subscription" });
    render(view());
    fireEvent.click(await screen.findByRole("button", { name: /^Start$/ }));
    expect(screen.getByText(/Google \(Gemini\)/)).toBeVisible();
    expect(screen.queryByText(/to OpenAI for changes/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("checkbox", { name: "Allow generation and isolated checks" }));
    fireEvent.click(screen.getByRole("button", { name: "Start mission" }));
    await waitFor(() => expect(autopilotApi.start).toHaveBeenCalledWith(
      "plan-1", expect.any(String), 2, "gemini_subscription",
    ));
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

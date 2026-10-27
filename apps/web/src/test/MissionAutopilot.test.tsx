import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MissionAutopilot } from "../components/MissionAutopilot";
import { autopilotApi, type Autopilot, type AutopilotStatus } from "../api/autopilotClient";

const state = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ workspace: { id: "workspace-1", role: state.role } }) }));
vi.mock("../components/VerificationPanel", () => ({ VerificationPanel: () => <div>Check evidence fixture</div> }));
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
    expect(autopilotApi.start).toHaveBeenCalledWith("plan-1", expect.any(String), 2);
    expect(screen.getByRole("link", { name: "Attempt 1" })).toHaveAttribute("href", expect.stringContaining("/app/build/build-1"));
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
  it("shows failures without pretending to continue in the background", async () => {
    vi.mocked(autopilotApi.status).mockRejectedValueOnce(new Error("Connection lost"));
    render(view());
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    expect(autopilotApi.start).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Refresh mission" }));
    expect(await screen.findByText("Ready")).toBeVisible();
  });
});

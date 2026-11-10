import { act, render, screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { EngineeringTeam, OfficeEngineeringTeam, type EngineeringTask } from "../components/EngineeringTeam";
import { teamRequest } from "../api/teamClient";

vi.mock("../api/teamClient", () => ({ teamRequest: vi.fn() }));
const fixture: EngineeringTask = {
  id: "fixture-execution", task_id: "fixture-task", ordinal: 1,
  title: "Explicit specialist fixture", state: "RUNNING", active: true,
  dependencies: [], read_paths: [], write_paths: ["app/layout.tsx"],
  summary: null, error_message: null,
};
afterEach(() => { vi.clearAllMocks(); vi.useRealTimers(); });

it("shows work only while the server reports a live lease and never ticks a proposal", () => {
  const view = render(<EngineeringTeam tasks={[fixture]} />);
  expect(screen.getByRole("status")).toHaveTextContent("Drafting changes");
  expect(screen.getByRole("status")).toHaveClass("specialist-active");
  view.rerender(<EngineeringTeam tasks={[{ ...fixture, active: false }]} />);
  expect(screen.getByRole("status")).toHaveTextContent("Worker disconnected");
  expect(screen.getByRole("status")).not.toHaveClass("specialist-active");
  view.rerender(<EngineeringTeam tasks={[{ ...fixture, state: "PROPOSED", active: false }]} />);
  expect(screen.getByRole("status")).toHaveTextContent("Proposed");
  expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
});

it("does not let a late response from a previous project replace the current team", async () => {
  let finishOld!: (tasks: EngineeringTask[]) => void;
  vi.mocked(teamRequest).mockImplementationOnce(() => new Promise(resolve => { finishOld = resolve; }))
    .mockResolvedValueOnce([{ ...fixture, title: "Current project fixture" }]);
  const view = render(<OfficeEngineeringTeam projectId="old" />);
  view.rerender(<OfficeEngineeringTeam projectId="current" />);
  await screen.findByText("Current project fixture");
  await act(async () => finishOld([fixture]));
  expect(screen.queryByText(fixture.title)).not.toBeInTheDocument();
  expect(teamRequest).toHaveBeenCalledTimes(2);
});

it("reports a lost Office connection without inventing activity", async () => {
  vi.mocked(teamRequest).mockRejectedValueOnce(new Error("Offline fixture"));
  render(<OfficeEngineeringTeam projectId="offline" />);
  await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("connection lost"));
  expect(screen.queryByLabelText("Engineering team")).not.toBeInTheDocument();
});

it("stops showing a retained worker as live when Office polling disconnects", async () => {
  vi.useFakeTimers();
  vi.mocked(teamRequest).mockResolvedValueOnce([fixture])
    .mockRejectedValueOnce(new Error("Disconnected fixture"));
  const view = render(<OfficeEngineeringTeam projectId="disconnecting" />);
  await act(async () => {});
  expect(screen.getByText("Drafting changes")).toHaveClass("specialist-active");
  await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
  expect(screen.queryByText("Drafting changes")).not.toBeInTheDocument();
  expect(screen.getByText("Worker disconnected")).not.toHaveClass("specialist-active");
  view.unmount();
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MissionComposer } from "../components/MissionComposer";
import { api } from "../api/client";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

const state = vi.hoisted(() => ({ projectId: "project-a", setSnapshot: vi.fn(), setActiveRunId: vi.fn() }));
vi.mock("../context/ProjectContext", () => ({ useProjects: () => ({ currentProject: { id: state.projectId }, previewMode: false, enablePreviewMode: vi.fn() }) }));
vi.mock("../context/OfficeContext", () => ({ useOffice: () => ({ setSnapshot: state.setSnapshot, setActiveRunId: state.setActiveRunId }) }));
beforeEach(() => { vi.restoreAllMocks(); state.projectId = "project-a"; state.setSnapshot.mockReset(); state.setActiveRunId.mockReset(); });

it("retries an unconfirmed mission with the same request identity to prevent duplicate agent work", async () => {
  const create = vi.spyOn(api, "createRun").mockRejectedValueOnce(new Error("Response lost")).mockResolvedValue(FIXTURE_RUN_SNAPSHOT);
  render(<MissionComposer />);
  const input = screen.getByRole("textbox", { name: "Mission request" });
  fireEvent.change(input, { target: { value: "Fix keyboard focus" } });
  fireEvent.click(screen.getByRole("button", { name: "Send Mission" }));
  expect(await screen.findByText("Response lost")).toBeVisible();
  expect(input).toHaveValue("Fix keyboard focus");
  fireEvent.click(screen.getByRole("button", { name: "Send Mission" }));
  await waitFor(() => expect(input).toHaveValue(""));
  expect(create.mock.calls[0][2]).toBe(create.mock.calls[1][2]);
  expect(state.setSnapshot).toHaveBeenCalledTimes(1);
});

it("does not install an old project's mission response after switching projects", async () => {
  let complete!: (snapshot: typeof FIXTURE_RUN_SNAPSHOT) => void;
  vi.spyOn(api, "createRun").mockImplementation(() => new Promise(resolve => { complete = resolve; }));
  const view = render(<MissionComposer />);
  fireEvent.change(screen.getByRole("textbox", { name: "Mission request" }), { target: { value: "Private task" } });
  fireEvent.click(screen.getByRole("button", { name: "Send Mission" }));
  state.projectId = "project-b"; view.rerender(<MissionComposer />);
  await act(async () => complete(FIXTURE_RUN_SNAPSHOT));
  expect(state.setSnapshot).not.toHaveBeenCalled();
  expect(screen.getByRole("textbox", { name: "Mission request" })).toHaveValue("");
});

import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { DedicatedOfficePage } from "../pages/DedicatedOfficePage";
import { FIXTURE_PROJECT, FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

const projectState = vi.hoisted(() => ({ wrongProject: false, error: null as string | null, select: vi.fn(), selectRun: vi.fn() }));
vi.mock("@daftar/office-scene", async original => {
  const React = await import("react");
  return { ...await original<typeof import("@daftar/office-scene")>(), OfficeCanvas: React.forwardRef(() => <p>Room fixture</p>) };
});
vi.mock("../context/ProjectContext", () => ({ useProjects: () => ({ currentProject: projectState.wrongProject ? { ...FIXTURE_PROJECT, id: "other", name: "Other project" } : FIXTURE_PROJECT, selectProject: projectState.select, error: projectState.error, agents: [], isBackendAvailable: true, previewMode: false, isLoading: false, enablePreviewMode: vi.fn(), disablePreviewMode: vi.fn() }) }));
vi.mock("../context/OfficeContext", () => ({ useOffice: () => ({ agentsState: {}, selectedAgentId: null, selectAgent: vi.fn(), reducedMotion: false, toggleReducedMotion: vi.fn(), isApprovalPending: false, setActiveRunId: projectState.selectRun, liveRunId: null, runSnapshot: FIXTURE_RUN_SNAPSHOT, setAgentsState: vi.fn(), cameraState: null, setCameraState: vi.fn(), events: [], connectionStatus: "connected" }) }));
vi.mock("../components/OfficeMissionDesk", () => ({ OfficeMissionDesk: () => <p>Mission desk fixture</p> }));
vi.mock("../components/OfficeMissionPicker", () => ({ OfficeMissionPicker: () => <p>Mission picker fixture</p> }));
beforeEach(() => { vi.restoreAllMocks(); projectState.wrongProject = false; projectState.error = null; projectState.select.mockReset(); projectState.selectRun.mockReset(); });
function page(query = "") { return <MemoryRouter initialEntries={[`/app/projects/${FIXTURE_PROJECT.id}/office${query}`]}><Routes><Route path="/app/projects/:projectId/office" element={<DedicatedOfficePage />} /></Routes></MemoryRouter>; }
function open(query = "") { return render(page(query)); }

it("loads the project from a direct Office link before displaying its room or following a mission", async () => {
  projectState.wrongProject = true;
  const view = open("?runId=pinned-mission");
  expect(projectState.select).toHaveBeenCalledWith(FIXTURE_PROJECT.id);
  expect(screen.getByRole("status")).toHaveTextContent("Opening office");
  expect(screen.queryByText("Other project")).not.toBeInTheDocument();
  expect(screen.queryByText("Room fixture")).not.toBeInTheDocument();
  expect(projectState.selectRun).not.toHaveBeenCalled();
  projectState.wrongProject = false;
  view.rerender(page("?runId=pinned-mission"));
  expect(screen.getByRole("heading", { name: FIXTURE_PROJECT.name })).toBeVisible();
  expect(await screen.findByText("Room fixture")).toBeInTheDocument();
  expect(projectState.selectRun).toHaveBeenCalledWith("pinned-mission");
});

it("offers retry without showing the previous project's data when project selection fails", () => {
  projectState.wrongProject = true; projectState.error = "Project unavailable";
  open();
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t open this office");
  expect(screen.queryByText("Room fixture")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Retry" }));
  expect(projectState.select).toHaveBeenCalledTimes(2);
});
it.each([true, false])("keeps the selected mission when opening another window (popup allowed: %s)", allowed => {
  const popup = vi.spyOn(window, "open").mockReturnValue(allowed ? { closed: false } as Window : null);
  open("?runId=pinned-mission");
  fireEvent.click(screen.getByRole("button", { name: "Open window" }));
  const url = new URL(String(popup.mock.calls[0][0]), "http://localhost");
  expect(url.searchParams.get("runId")).toBe("pinned-mission");
  expect(url.searchParams.get("window")).toBe("true");
  expect(popup).toHaveBeenCalledTimes(allowed ? 1 : 2);
  if (!allowed) expect(popup.mock.calls[1][0]).toBe(popup.mock.calls[0][0]);
});
it("opens the displayed mission when there is no explicit pin", () => {
  const popup = vi.spyOn(window, "open").mockReturnValue({ closed: false } as Window);
  open(); fireEvent.click(screen.getByRole("button", { name: "Open window" }));
  const url = new URL(String(popup.mock.calls[0][0]), "http://localhost");
  expect(url.searchParams.get("runId")).toBe(FIXTURE_RUN_SNAPSHOT.run.id);
});

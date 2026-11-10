import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, expect, it, vi } from "vitest";
import { ProjectTeamPanel } from "../components/ProjectTeamPanel";
import { projectTeamApi, type ProjectTeam } from "../api/projectTeamClient";

const state = vi.hoisted(() => ({ role: "owner", user: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ session: { user: { id: state.user } }, workspace: { id: "workspace", role: state.role } }) }));
const owner = { id: "owner", email: "owner@example.com", role: "owner" as const };
const member = { id: "member", email: "member@example.com", role: "member" as const };
const team: ProjectTeam = { project_id: "project", members: [owner], available: [member] };
const joined: ProjectTeam = { ...team, members: [owner, member], available: [] };
function panel(id = "project") { return <MemoryRouter><ProjectTeamPanel projectId={id} /></MemoryRouter>; }
beforeEach(() => {
  vi.restoreAllMocks(); state.role = "owner"; state.user = "owner";
  vi.spyOn(projectTeamApi, "get").mockResolvedValue(team);
  vi.spyOn(projectTeamApi, "add").mockResolvedValue(joined);
  vi.spyOn(projectTeamApi, "remove").mockResolvedValue({ ...team, members: [], available: [owner, member] });
});
it("adds an existing workspace teammate to a project", async () => {
  render(panel());
  fireEvent.click(await screen.findByRole("combobox", { name: "Add project teammate" }));
  fireEvent.click(screen.getByRole("option", { name: member.email }));
  fireEvent.click(screen.getByRole("button", { name: "Add to project" }));
  expect(await screen.findByRole("button", { name: "Remove member@example.com from project" })).toBeInTheDocument();
  expect(projectTeamApi.add).toHaveBeenCalledWith("project", "member");
  expect(screen.getByRole("link", { name: "Invite teammate" })).toHaveAttribute("href", "/app/team");
});
it("lets a member join themselves without owner controls", async () => {
  state.role = "member"; state.user = "member";
  render(panel());
  fireEvent.click(await screen.findByRole("button", { name: "Join project" }));
  expect(await screen.findByRole("button", { name: "Remove member@example.com from project" })).toHaveTextContent("Leave project");
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Remove owner@example.com from project" })).not.toBeInTheDocument();
});
it("requires explicit confirmation before leaving and releasing assignments", async () => {
  render(panel());
  fireEvent.click(await screen.findByRole("button", { name: "Remove owner@example.com from project" }));
  expect(screen.getByRole("dialog")).toHaveTextContent("assigned tasks will be released");
  fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
  expect(projectTeamApi.remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Remove owner@example.com from project" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove and release tasks" }));
  await waitFor(() => expect(projectTeamApi.remove).toHaveBeenCalledWith("project", "owner"));
  expect(await screen.findByText("No teammates yet")).toBeInTheDocument();
});
it("does not let a stale project response replace a new project's roster", async () => {
  let finish!: (value: ProjectTeam) => void;
  vi.mocked(projectTeamApi.get).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
  const view = render(panel());
  vi.mocked(projectTeamApi.get).mockResolvedValue({ project_id: "next", members: [member], available: [] });
  view.rerender(panel("next"));
  expect(await screen.findByText(member.email)).toBeInTheDocument();
  await act(async () => finish(team));
  expect(screen.queryByText(owner.email)).not.toBeInTheDocument();
});
it("keeps the roster and offers refresh after a failed write", async () => {
  vi.mocked(projectTeamApi.remove).mockRejectedValue(new Error("Refresh the current state before retrying."));
  render(panel());
  fireEvent.click(await screen.findByRole("button", { name: "Remove owner@example.com from project" }));
  fireEvent.click(screen.getByRole("button", { name: "Remove and release tasks" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Refresh the current state");
  expect(screen.getByRole("button", { name: "Cancel" })).toBeEnabled();
  expect(screen.getByText(owner.email, { exact: true })).toBeInTheDocument();
});

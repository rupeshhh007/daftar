import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PlanTeamTasks } from "../components/TaskTeamTools";
import { taskCollaborationApi, type PlanCollaboration } from "../api/taskCollaborationClient";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

const state = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ enabled: true, session: { user: { id: "member-1" } }, workspace: { id: "workspace-1", role: state.role } }) }));
const task = FIXTURE_RUN_SNAPSHOT.current_plan!.tasks[0];
const data: PlanCollaboration = { plan_id: "plan-1", assignments: [{ task_id: task.id, assigned_user_id: null, revision: 0 }], members: [{ id: "member-1", email: "member@example.com", role: "member" }, { id: "owner-1", email: "owner@example.com", role: "owner" }] };
function view(change?: string) { return <PlanTeamTasks planId="plan-1" change={change}>{footer => footer(task)}</PlanTeamTasks>; }

describe("Team task controls", () => {
  beforeEach(() => {
    vi.restoreAllMocks(); state.role = "owner";
    vi.spyOn(taskCollaborationApi, "plan").mockResolvedValue(data);
    vi.spyOn(taskCollaborationApi, "comments").mockResolvedValue({ items: [], older_than: null });
    vi.spyOn(taskCollaborationApi, "assign").mockResolvedValue({ task_id: task.id, assigned_user_id: "member-1", revision: 1 });
    vi.spyOn(taskCollaborationApi, "comment").mockResolvedValue({ id: "comment-1", task_id: task.id, author_id: "member-1", author_email: "member@example.com", body: "Check this layout", created_at: "2026-10-26T12:00:00Z" });
  });
  it("lets a member claim a task without implying criterion verification", async () => {
    state.role = "member"; render(view());
    fireEvent.click(await screen.findByRole("button", { name: "Claim task" }));
    await waitFor(() => expect(taskCollaborationApi.assign).toHaveBeenCalledWith(task.id, "member-1", 0));
    expect(screen.queryByRole("checkbox")).not.toBeInTheDocument();
  });
  it("does not let members take a task assigned to someone else", async () => {
    state.role = "member";
    vi.mocked(taskCollaborationApi.plan).mockResolvedValue({ ...data, assignments: [{ task_id: task.id, assigned_user_id: "owner-1", revision: 2 }] });
    render(view());
    expect(await screen.findByText("owner@example.com")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Claim task" })).not.toBeInTheDocument();
  });
  it("loads discussion only when opened and saves a comment", async () => {
    render(view());
    fireEvent.click(await screen.findByText("Discussion"));
    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: "Check this layout" } });
    fireEvent.click(screen.getByRole("button", { name: /^Comment$/ }));
    expect(await screen.findByText("Check this layout")).toBeVisible();
    expect(input).toHaveValue("");
    expect(taskCollaborationApi.comment).toHaveBeenCalledWith(task.id, "Check this layout", expect.any(String));
  });
  it("retains a failed draft and reuses its request identity on retry", async () => {
    vi.mocked(taskCollaborationApi.comment).mockRejectedValueOnce(new Error("Connection lost"));
    render(view()); fireEvent.click(await screen.findByText("Discussion"));
    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: "Check this layout" } });
    fireEvent.click(screen.getByRole("button", { name: /^Comment$/ }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
    expect(input).toHaveValue("Check this layout");
    fireEvent.click(screen.getByRole("button", { name: /^Comment$/ }));
    await waitFor(() => expect(input).toHaveValue(""));
    expect(vi.mocked(taskCollaborationApi.comment).mock.calls[0][2]).toBe(vi.mocked(taskCollaborationApi.comment).mock.calls[1][2]);
  });
  it("clears a saved draft when a shared event refresh arrives before the response", async () => {
    let finish!: (value: Awaited<ReturnType<typeof taskCollaborationApi.comment>>) => void;
    vi.mocked(taskCollaborationApi.comment).mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    const { rerender } = render(view());
    fireEvent.click(await screen.findByText("Discussion"));
    const input = await screen.findByRole("textbox");
    fireEvent.change(input, { target: { value: "Check this layout" } });
    fireEvent.click(screen.getByRole("button", { name: /^Comment$/ }));
    await waitFor(() => expect(taskCollaborationApi.comment).toHaveBeenCalled());
    rerender(view("task-event-2"));
    await act(async () => { finish({ id: "comment-1", task_id: task.id, author_id: "member-1", author_email: "member@example.com", body: "Check this layout", created_at: "2026-10-26T12:00:00Z" }); });
    await waitFor(() => expect(input).toHaveValue(""));
    expect(screen.getAllByText("Check this layout")).toHaveLength(1);
  });
});

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { TeamAssistantPage } from "../pages/TeamAssistantPage";
import { assistantApi, type AssistantChat } from "../api/assistantClient";
import { api } from "../api/client";
import { runtimeApi } from "../api/runtimeClient";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";

vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ workspace: { id: "workspace-1", role: "owner" } }) }));
vi.mock("../context/ProjectContext", () => ({ useProjects: () => ({ projects: [{ id: "project-1", name: "Portfolio" }] }) }));
const chat: AssistantChat = { id: "chat-1", project_id: "project-1", title: "Fixture chat", model: "fixture-model", created_at: "2026-11-07T12:00:00Z", updated_at: "2026-11-07T12:00:00Z", messages: [] };
const user = { id: "user-1", seq: 1, role: "user", state: "COMPLETED", body: "Prepare a small feature", mission_draft: null, error_code: null, created_at: chat.created_at };
const answer = { id: "answer-1", seq: 2, role: "assistant", state: "COMPLETED", body: "**Fixture answer**\n\n```ts\nconst count = 1;\n```\n\n| Item | State |\n| --- | --- |\n| Plan | Ready |", mission_draft: "Implement a small explicitly requested feature", error_code: null, created_at: chat.created_at };
function open(path = "/app/chat") { return render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/app/chat" element={<TeamAssistantPage />} /><Route path="/app/chat/:conversationId" element={<TeamAssistantPage />} /><Route path="/app/projects/:projectId/missions/:runId" element={<p>Mission destination fixture</p>} /></Routes></MemoryRouter>); }
describe("Workspace ChatGPT assistant", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(assistantApi, "status").mockResolvedValue({ configured: true, worker_online: true, provider: "chatgpt_plan", model: "fixture-model" });
    vi.spyOn(assistantApi, "list").mockResolvedValue({ items: [chat] });
    vi.spyOn(assistantApi, "create").mockResolvedValue(chat);
    vi.spyOn(assistantApi, "get").mockResolvedValue({ ...chat, messages: [user, answer] });
  });
  it("links an unconfigured assistant directly to Connections", async () => {
    vi.mocked(assistantApi.status).mockResolvedValue({ configured:false, worker_online:false, provider:"chatgpt_plan", model:"fixture-model" });
    open();
    expect(await screen.findByRole("link", { name:"Connections" })).toHaveAttribute("href", "/app/team#connections");
  });
  it("renders real responses as formatted Markdown and never launches a mission on navigation", async () => {
    const create = vi.spyOn(api, "createRun");
    const runtime = vi.spyOn(runtimeApi, "ensureSession");
    open("/app/chat/chat-1");
    expect(await screen.findByText("Fixture answer")).toBeVisible();
    expect(screen.getByRole("table")).toHaveTextContent("PlanReady");
    expect(screen.getByText("const")).toBeVisible();
    expect(create).not.toHaveBeenCalled();
    expect(runtime).not.toHaveBeenCalled();
  });
  it("retains a failed-send draft and retries the same saved conversation and request key", async () => {
    const send = vi.spyOn(assistantApi, "send").mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValue({ ...chat, messages: [user, { ...answer, state: "QUEUED", body: "", mission_draft: null }] });
    open();
    await waitFor(() => expect(screen.getByRole("textbox", { name: "Chat prompt input" })).toBeEnabled());
    fireEvent.change(screen.getByRole("textbox", { name: "Chat prompt input" }), { target: { value: "Prepare a small feature" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Failed to fetch");
    expect(screen.getByRole("textbox")).toHaveValue("Prepare a small feature");
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    expect(await screen.findByText("Fixture answer")).toBeVisible();
    expect(assistantApi.create).toHaveBeenCalledTimes(1);
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
  });
  it("creates a mission only from an explicit action using the selected chat project", async () => {
    const create = vi.spyOn(api, "createRun").mockResolvedValue(FIXTURE_RUN_SNAPSHOT);
    const view = open("/app/chat/chat-1");
    fireEvent.click(await screen.findByRole("button", { name: "Create mission" }));
    expect(await screen.findByText("Mission destination fixture")).toBeVisible();
    expect(create).toHaveBeenCalledWith("project-1", { request_text: answer.mission_draft, title: answer.mission_draft }, `assistant-${answer.id}`);
    view.unmount();
    open("/app/chat/chat-1");
    fireEvent.click(await screen.findByRole("button", { name: "Create mission" }));
    await screen.findByText("Mission destination fixture");
    expect(create.mock.calls[1]).toEqual(create.mock.calls[0]);
  });
  it("does not accept requests while the worker is offline", async () => {
    vi.mocked(assistantApi.status).mockResolvedValue({ configured: true, worker_online: false, provider: "chatgpt_plan", model: "fixture-model" });
    const send = vi.spyOn(assistantApi, "send");
    open();
    expect(await screen.findByText("Assistant offline")).toBeVisible();
    expect(screen.getByRole("textbox")).toBeDisabled();
    expect(send).not.toHaveBeenCalled();
  });
  it("stops a queued reply and retains its user message", async () => {
    vi.mocked(assistantApi.get).mockResolvedValue({ ...chat, messages: [user, { ...answer, state: "QUEUED", body: "" }] });
    const cancel = vi.spyOn(assistantApi, "cancel").mockImplementation(async () => {
      const value = { ...chat, messages: [user, { ...answer, state: "CANCELLED", body: "" }] };
      vi.mocked(assistantApi.get).mockResolvedValue(value);
      return value;
    });
    open("/app/chat/chat-1");
    fireEvent.click(await screen.findByRole("button", { name: "Stop generation" }));
    expect(await screen.findByText("Stopped")).toBeVisible();
    expect(screen.getByText(user.body)).toBeVisible();
    expect(cancel).toHaveBeenCalledWith("workspace-1", "chat-1", "answer-1");
  });
  it("ignores an old conversation response after starting a new chat", async () => {
    let resolve!: (value: AssistantChat) => void;
    vi.mocked(assistantApi.get).mockReturnValue(new Promise(value => { resolve = value; }));
    open("/app/chat/chat-1");
    fireEvent.click(screen.getByRole("button", { name: /^New chat$/ }));
    await act(async () => resolve({ ...chat, messages: [user, answer] }));
    expect(screen.queryByText("Fixture answer")).not.toBeInTheDocument();
  });
  it("closes mobile history with Escape and preserves a draft when choosing the current chat", async () => {
    open("/app/chat/chat-1");
    await screen.findByText("Fixture answer");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Unsent fixture draft" } });
    const toggle = screen.getByRole("button", { name: "Toggle chat history" });
    toggle.focus();
    fireEvent.click(toggle);
    expect(screen.getByRole("dialog", { name: "Chat history" })).toBeVisible();
    fireEvent.click(screen.getByRole("link", { name: "Fixture chat" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("textbox")).toHaveValue("Unsent fixture draft");
    fireEvent.click(toggle);
    fireEvent(screen.getByRole("dialog"), new Event("cancel", { bubbles: true, cancelable: true }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(toggle).toHaveFocus();
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: "Close chat history" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
  it("does not send an abandoned draft when creation finishes after New chat", async () => {
    let resolve!: (value: AssistantChat) => void;
    vi.mocked(assistantApi.create).mockReturnValue(new Promise(value => { resolve = value; }));
    const send = vi.spyOn(assistantApi, "send");
    open();
    await waitFor(() => expect(screen.getByRole("textbox")).toBeEnabled());
    expect(screen.getByRole("textbox")).toHaveAttribute("maxlength", "8000");
    fireEvent.change(screen.getByRole("textbox"), { target: { value: "Abandoned draft" } });
    fireEvent.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(assistantApi.create).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: /^New chat$/ }));
    await act(async () => resolve(chat));
    expect(send).not.toHaveBeenCalled();
    expect(screen.getByRole("textbox")).toHaveValue("");
  });
});

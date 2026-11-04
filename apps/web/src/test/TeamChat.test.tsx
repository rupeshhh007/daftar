import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { TeamChat } from "../components/TeamChat";
import { teamChatApi, type TeamMessage } from "../api/teamChatClient";
import { TeamRequestError } from "../api/teamClient";

const message: TeamMessage = { id: "m-1", workspace_id: "w-1", author_id: "teammate", author_email: "member@example.com", body: "Preview is ready", created_at: "2026-11-04T12:00:00.000001Z" };
beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(teamChatApi, "messages").mockResolvedValue({ items: [message], older_than: null, more_after: false });
});

it("loads shared messages without triggering agents and only shows confirmed sends", async () => {
  let confirm!: (value: TeamMessage) => void;
  const send = vi.spyOn(teamChatApi, "send").mockImplementation(() => new Promise(resolve => { confirm = resolve; }));
  render(<TeamChat workspaceId="w-1" userId="me" />);
  expect(await screen.findByText("Preview is ready")).toBeVisible();
  const input = screen.getByRole("textbox", { name: "Message your team" });
  fireEvent.change(input, { target: { value: "I’ll review it" } });
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(screen.queryByText("I’ll review it", { selector: "p" })).not.toBeInTheDocument();
  await act(async () => confirm({ ...message, id: "m-2", author_id: "me", body: "I’ll review it" }));
  expect(await screen.findByText("I’ll review it", { selector: "p" })).toBeVisible();
  expect(input).toHaveValue("");
  expect(send).toHaveBeenCalledWith("w-1", "I’ll review it", expect.any(String));
});

it("retains an unconfirmed draft and reuses its delivery key on retry", async () => {
  const send = vi.spyOn(teamChatApi, "send").mockRejectedValueOnce(new Error("Connection lost")).mockResolvedValue({ ...message, id: "m-2", author_id: "me", body: "Review this" });
  render(<TeamChat workspaceId="w-1" userId="me" />);
  await screen.findByText("Preview is ready");
  const input = screen.getByRole("textbox", { name: "Message your team" });
  fireEvent.change(input, { target: { value: "Review this" } }); fireEvent.click(screen.getByRole("button", { name: "Send" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Connection lost");
  expect(input).toHaveValue("Review this");
  fireEvent.click(screen.getByRole("button", { name: "Send" }));
  await waitFor(() => expect(input).toHaveValue(""));
  expect(send.mock.calls[0][2]).toBe(send.mock.calls[1][2]);
});

it("catches up after focus, preserving loaded history without duplicating messages", async () => {
  vi.mocked(teamChatApi.messages).mockResolvedValueOnce({ items: [message], older_than: "old", more_after: false }).mockResolvedValue({ items: [{ ...message, id: "m-2", body: "Review passed" }], older_than: null, more_after: false });
  render(<TeamChat workspaceId="w-1" userId="me" />);
  await screen.findByText("Preview is ready");
  fireEvent.focus(window);
  expect(await screen.findByText("Review passed")).toBeVisible();
  expect(teamChatApi.messages).toHaveBeenLastCalledWith("w-1", { after: "m-1" });
  expect(screen.getByRole("button", { name: "Earlier messages" })).toBeVisible();
  expect(screen.getAllByText("Review passed")).toHaveLength(1);
});

it("drops an old workspace response and draft when the workspace changes", async () => {
  let resolve!: (page: Awaited<ReturnType<typeof teamChatApi.messages>>) => void;
  vi.mocked(teamChatApi.messages).mockImplementationOnce(() => new Promise(done => { resolve = done; })).mockResolvedValue({ items: [], older_than: null, more_after: false });
  const view = render(<TeamChat workspaceId="w-1" userId="me" />);
  fireEvent.change(screen.getByRole("textbox"), { target: { value: "private draft" } });
  view.rerender(<TeamChat workspaceId="w-2" userId="me" />);
  await screen.findByText("Start the conversation.");
  await act(async () => resolve({ items: [message], older_than: null, more_after: false }));
  expect(screen.queryByText("Preview is ready")).not.toBeInTheDocument();
  expect(screen.getByRole("textbox")).toHaveValue("");
});

it("clears retained messages when membership is lost", async () => {
  vi.mocked(teamChatApi.messages).mockResolvedValueOnce({ items: [message], older_than: null, more_after: false }).mockRejectedValue(new TeamRequestError("Workspace was not found", "WORKSPACE_NOT_FOUND", null));
  render(<TeamChat workspaceId="w-1" userId="me" />);
  await screen.findByText("Preview is ready");
  fireEvent.focus(window);
  expect(await screen.findByRole("alert")).toHaveTextContent("Workspace was not found");
  expect(screen.queryByText("Preview is ready")).not.toBeInTheDocument();
  expect(screen.getByRole("textbox")).toBeDisabled();
});

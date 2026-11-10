import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ChatPage } from "../pages/ChatPage";
import { runtimeApi } from "../api/runtimeClient";

describe("ChatPage Component & Workflow", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    runtimeApi.setCsrfToken("csrf-mock-token");

    vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("csrf-mock-token");
    vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue({
      connected: true,
      authorized: true,
      plan_usage_authorized: true,
      reauthentication_required: false,
      active_account: {
        id: "account-123",
        display_name: "rupesh",
        email: "rupesh@example.com",
        active: true,
        scopes: ["user.read", "model.request"],
        state: "CONNECTED",
        expires_at: new Date(Date.now() + 3600000).toISOString(),
      },
    });

    vi.spyOn(runtimeApi, "getModels").mockResolvedValue({
      items: [
        { slug: "gpt-4o", display_name: "GPT-4o" },
        { slug: "gpt-4o-mini", display_name: "GPT-4o Mini" },
      ],
    });

    vi.spyOn(runtimeApi, "listConversations").mockResolvedValue({
      items: [],
    });
  });

  it("renders Chat page header with editorial title and model picker", async () => {
    render(
      <MemoryRouter initialEntries={["/app/chat"]}>
        <Routes>
          <Route path="/app/chat" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>,
    );

    expect(screen.getByRole("heading", { name: /^Chat/i })).toBeInTheDocument();
    expect(
      screen.queryByText("Think. Plan. Explore. Together."),
    ).not.toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getAllByText("Connected")[0]).toBeInTheDocument();
    });
  });

  it("renders empty state with editorial inspiration prompt cards", async () => {
    render(
      <MemoryRouter initialEntries={["/app/chat"]}>
        <Routes>
          <Route path="/app/chat" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("heading", { name: "New chat" }),
      ).toBeInTheDocument();
    });

    expect(
      screen.getByRole("textbox", { name: "Chat prompt input" }),
    ).toBeInTheDocument();
  });

  it("loads a starter into the composer without sending it", async () => {
    const send = vi.spyOn(runtimeApi, "sendMessage");
    render(
      <MemoryRouter initialEntries={["/app/chat"]}>
        <Routes>
          <Route path="/app/chat" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Debug an issue" }),
    );
    const composer = screen.getByRole("textbox", { name: "Chat prompt input" });
    expect(composer).toHaveValue(
      "Help me debug an issue. Ask me for the error message and relevant code first.",
    );
    expect(composer).toHaveFocus();
    expect(send).not.toHaveBeenCalled();
  });

  it("sends message and creates new conversation when starting from /app/chat", async () => {
    const createConvMock = vi
      .spyOn(runtimeApi, "createConversation")
      .mockResolvedValue({
        id: "new-conv-uuid",
        title: "How does indexing work?",
        model: "gpt-4o",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });

    const sendMsgMock = vi.spyOn(runtimeApi, "sendMessage").mockResolvedValue({
      user_message_id: "user-msg-uuid",
      assistant_message_id: "asst-msg-uuid",
      stream_url: "/api/v1/runtime/chat/messages/asst-msg-uuid/stream",
      idempotent_replay: false,
    });

    vi.spyOn(runtimeApi, "subscribeChatMessage").mockImplementation(
      (_url, onEvent) => {
        setTimeout(() => {
          onEvent({
            type: "chat.snapshot",
            content: "Indexes speed up read queries.",
          });
          onEvent({
            type: "chat.completed",
            content:
              "Indexes speed up read queries by creating B-Tree structures.",
          });
        }, 10);
        return () => {};
      },
    );

    render(
      <MemoryRouter initialEntries={["/app/chat"]}>
        <Routes>
          <Route path="/app/chat" element={<ChatPage />} />
          <Route path="/app/chat/:conversationId" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>,
    );

    const textarea = screen.getByRole("textbox", { name: "Chat prompt input" });
    fireEvent.change(textarea, {
      target: { value: "How does indexing work?" },
    });

    const sendButton = screen.getByTitle("Send message");
    fireEvent.click(sendButton);

    await waitFor(() => {
      expect(createConvMock).toHaveBeenCalled();
      expect(sendMsgMock).toHaveBeenCalled();
    });
  });

  it("renders disconnected prompt when account is not connected", async () => {
    vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue({
      connected: false,
      authorized: false,
      plan_usage_authorized: false,
      reauthentication_required: false,
      active_account: null,
    });

    render(
      <MemoryRouter initialEntries={["/app/chat"]}>
        <Routes>
          <Route path="/app/chat" element={<ChatPage />} />
        </Routes>
      </MemoryRouter>,
    );

    await waitFor(() => {
      expect(
        screen.getByRole("button", { name: /Connect ChatGPT/i }),
      ).toBeInTheDocument();
    });
  });
});

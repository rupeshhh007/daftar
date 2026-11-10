import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import { ChatPage } from "../pages/ChatPage";
import { BuildPage } from "../pages/BuildPage";
import { api } from "../api/client";
import { FIXTURE_RUN_SNAPSHOT } from "../fixtures/contractFixtures";
import { parseUnifiedDiff, DiffViewer } from "../components/DiffViewer";
import { runtimeApi, resolveRuntimeBase } from "../api/runtimeClient";
import type {
  ConversationDetailResponse,
  ConnectionStatusResponse,
  ModelListResponse,
  RuntimeCapabilitiesResponse,
  RepositoryResponse,
} from "../types";

// Mock data fixtures
const mockConnectionAuthorized: ConnectionStatusResponse = {
  connected: true,
  authorized: true,
  plan_usage_authorized: true,
  reauthentication_required: false,
  active_account: {
    id: "acc-1",
    email: "operator@example.com",
    display_name: "Test Operator",
    state: "CONNECTED",
    scopes: ["chatgpt.tokens.use.direct"],
    active: true,
    expires_at: "2026-10-16T00:00:00Z",
  },
};

const mockConnectionUnauthorized: ConnectionStatusResponse = {
  connected: false,
  authorized: false,
  plan_usage_authorized: false,
  reauthentication_required: false,
  active_account: null,
};

const mockModels: ModelListResponse = {
  items: [
    { slug: "gpt-5.2", display_name: "GPT-5.2 Codex" },
    { slug: "gpt-5-mini", display_name: "GPT-5 Mini" },
  ],
};

const mockCapabilitiesAvailable: RuntimeCapabilitiesResponse = {
  automatic_provider_fallback: false,
  provider: "chatgpt_plan",
  separately_billed_api_enabled: false,
  usage_display: "Unavailable",
  max_simultaneous_coding_agents: 1,
  max_simultaneous_chat_generations: 2,
  chat_subscriber_queue_size: 256,
  codex_version: "codex-cli 0.9.1",
  max_corrective_retries: 2,
  capabilities: [
    { name: "chat", available: true },
    { name: "plan", available: true, reason: "Existing mission planning API" },
    { name: "build", available: true, reason: null },
    {
      name: "review",
      available: false,
      reason: "Not implemented in Milestone 1C",
    },
    {
      name: "team",
      available: false,
      reason: "Multi-agent execution is disabled",
    },
  ],
};

const mockCapabilitiesUnavailable: RuntimeCapabilitiesResponse = {
  ...mockCapabilitiesAvailable,
  codex_version: null,
  capabilities: [
    { name: "chat", available: true },
    { name: "plan", available: true, reason: "Existing mission planning API" },
    {
      name: "build",
      available: false,
      reason: "Official Codex CLI is not installed",
    },
    {
      name: "review",
      available: false,
      reason: "Not implemented in Milestone 1C",
    },
    {
      name: "team",
      available: false,
      reason: "Multi-agent execution is disabled",
    },
  ],
};

const mockRepo: RepositoryResponse = {
  id: "repo-1",
  canonical_path: "/workspace/my-app",
  display_name: "my-app",
  current_branch: "main",
  dirty: false,
  write_approved: true,
  created_at: "2026-10-15T09:00:00Z",
};

describe("Integration Regressions: Review Comment Verification", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("P0-A: Dev browser ↔ runtime Origin & Localhost Configuration", () => {
    it("resolves runtime base URL to localhost:8000 in browser environment", () => {
      const base = resolveRuntimeBase();
      expect(base).toContain(":8000/api/v1/runtime");
    });
  });

  describe("P1-B: Empty Chat first-message atomic flow & server ID preservation", () => {
    it("creates conversation, sends message, replaces client IDs with server IDs, and consumes stream", async () => {
      let chatEventHandler: ((event: any) => void) | null = null;
      const unsubscribeSpy = vi.fn();

      vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("test-csrf");
      vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue(
        mockConnectionAuthorized,
      );
      vi.spyOn(runtimeApi, "getModels").mockResolvedValue(mockModels);
      vi.spyOn(runtimeApi, "createConversation").mockResolvedValue({
        id: "conv-atomic-1",
        title: "Hello World",
        model: "gpt-5.2",
        created_at: "2026-10-15T10:00:00Z",
        updated_at: "2026-10-15T10:00:00Z",
      });
      vi.spyOn(runtimeApi, "sendMessage").mockResolvedValue({
        user_message_id: "server-user-msg-1",
        assistant_message_id: "server-assistant-msg-1",
        stream_url:
          "/api/v1/runtime/chat/messages/server-assistant-msg-1/stream",
        idempotent_replay: false,
      });
      vi.spyOn(runtimeApi, "subscribeChatMessage").mockImplementation(
        (_url, onEvent, _onError) => {
          chatEventHandler = onEvent;
          return unsubscribeSpy;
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

      // Wait for models to load and populate selected model
      await waitFor(() => {
        expect(
          screen.getAllByText("GPT-5.2 Codex").length,
        ).toBeGreaterThanOrEqual(1);
      });

      const textarea = screen.getByRole("textbox", {
        name: "Chat prompt input",
      });
      fireEvent.change(textarea, { target: { value: "Hello World" } });

      const sendButton = screen.getByTitle("Send message");
      fireEvent.click(sendButton);

      // Verify conversation created and message sent with server IDs
      await waitFor(() => {
        expect(runtimeApi.createConversation).toHaveBeenCalledWith(
          "Hello World",
          "gpt-5.2",
        );
        expect(runtimeApi.sendMessage).toHaveBeenCalledWith(
          "conv-atomic-1",
          "Hello World",
        );
      });

      // Stream delta events into the assistant message
      expect(chatEventHandler).not.toBeNull();
      chatEventHandler!({
        type: "chat.delta",
        delta: "Hello there, ",
        message_id: "server-assistant-msg-1",
      });

      await waitFor(() => {
        expect(screen.getByText(/Hello there,/i)).toBeInTheDocument();
      });

      chatEventHandler!({
        type: "chat.delta",
        delta: "how can I assist you?",
        message_id: "server-assistant-msg-1",
      });

      await waitFor(() => {
        expect(
          screen.getByText(/Hello there, how can I assist you\?/i),
        ).toBeInTheDocument();
      });

      // Terminal completion closes stream
      chatEventHandler!({
        type: "chat.completed",
        content: "Hello there, how can I assist you?",
        message_id: "server-assistant-msg-1",
      });

      await waitFor(() => {
        expect(unsubscribeSpy).toHaveBeenCalled();
      });
    });
  });

  describe("P1-C: Model selector locks to persisted conversation and prompts on switch", () => {
    it("locks model on existing conversation and opens switch-model prompt when clicking another model", async () => {
      const persistedConv: ConversationDetailResponse = {
        id: "conv-fixed-1",
        title: "Database Indexing",
        model: "gpt-5-mini",
        created_at: "2026-10-15T10:00:00Z",
        updated_at: "2026-10-15T10:00:00Z",
        messages: [],
      };

      vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("test-csrf");
      vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue(
        mockConnectionAuthorized,
      );
      vi.spyOn(runtimeApi, "getModels").mockResolvedValue(mockModels);
      vi.spyOn(runtimeApi, "getConversation").mockResolvedValue(persistedConv);

      render(
        <MemoryRouter initialEntries={["/app/chat/conv-fixed-1"]}>
          <Routes>
            <Route path="/app/chat/:conversationId" element={<ChatPage />} />
            <Route path="/app/chat" element={<ChatPage />} />
          </Routes>
        </MemoryRouter>,
      );

      await waitFor(() => {
        expect(screen.getByText("Database Indexing")).toBeInTheDocument();
      });

      // The model selector pill shows the conversation's model (gpt-5-mini)
      const modelPickerButton = screen.getByRole("combobox", { name: "Conversation model" });
      expect(modelPickerButton).toHaveAttribute("title", "Locked to gpt-5-mini for this conversation");
      await waitFor(() => expect(modelPickerButton).toHaveTextContent("GPT-5 Mini"));

      // Click to open model picker dropdown
      fireEvent.click(modelPickerButton);

      // Click a different model (GPT-5.2 Codex)
      const otherModelOption = await screen.findByRole("option", { name: "GPT-5.2 Codex" });
      fireEvent.click(otherModelOption);

      // Modal prompt appears
      await waitFor(() => {
        expect(screen.getByText("Change model?")).toBeInTheDocument();
        expect(screen.getByText(/This chat uses/i)).toBeInTheDocument();
      });

      // Click "Start New Chat"
      const startNewChatBtn = screen.getByText("Start New Chat");
      fireEvent.click(startNewChatBtn);

      // Navigates to new chat where gpt-5.2 is selected
      await waitFor(() => {
        expect(screen.queryByText("Change model?")).not.toBeInTheDocument();
      });
    });
  });

  describe("P1-D: SSE reconnecting vs terminal events", () => {
    it("shows reconnecting indicator on drop, keeps Stop button, and handles empty snapshot correctly", async () => {
      let errorHandler: ((err: Error, isReconnecting: boolean) => void) | null =
        null;
      let eventHandler: ((event: any) => void) | null = null;

      vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("test-csrf");
      vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue(
        mockConnectionAuthorized,
      );
      vi.spyOn(runtimeApi, "getModels").mockResolvedValue(mockModels);
      vi.spyOn(runtimeApi, "createConversation").mockResolvedValue({
        id: "conv-stream-1",
        title: "Streaming Test",
        model: "gpt-5.2",
        created_at: "2026-10-15T10:00:00Z",
        updated_at: "2026-10-15T10:00:00Z",
      });
      vi.spyOn(runtimeApi, "sendMessage").mockResolvedValue({
        user_message_id: "user-1",
        assistant_message_id: "asst-1",
        stream_url: "/api/v1/runtime/chat/messages/asst-1/stream",
        idempotent_replay: false,
      });
      vi.spyOn(runtimeApi, "subscribeChatMessage").mockImplementation(
        (_url, onEvent, onError) => {
          eventHandler = onEvent;
          errorHandler = onError || null;
          return vi.fn();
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

      await waitFor(() => {
        expect(
          screen.getAllByText("GPT-5.2 Codex").length,
        ).toBeGreaterThanOrEqual(1);
      });

      const textarea = screen.getByRole("textbox", {
        name: "Chat prompt input",
      });
      fireEvent.change(textarea, { target: { value: "Run stream test" } });
      fireEvent.click(screen.getByTitle("Send message"));

      await waitFor(() => {
        expect(runtimeApi.sendMessage).toHaveBeenCalled();
      });

      // Simulate network disconnect with isReconnecting = true
      errorHandler!(new Error("Network glitch"), true);

      // Reconnecting banner should appear
      await waitFor(() => {
        expect(screen.getByText("Reconnecting stream...")).toBeInTheDocument();
      });

      // Stop button must remain available
      expect(screen.getByTitle("Stop generation")).toBeInTheDocument();

      // Snapshot with empty string should reset/preserve empty content truthfully
      eventHandler!({
        type: "chat.snapshot",
        content: "",
        message_id: "asst-1",
      });

      // Next delta builds on top
      eventHandler!({
        type: "chat.delta",
        delta: "Reconnected cleanly.",
        message_id: "asst-1",
      });

      await waitFor(() => {
        expect(screen.getByText(/Reconnected cleanly\./i)).toBeInTheDocument();
      });
    });
  });

  describe("P1-E: Operator evidence with renames, binary diffs, and spaces in paths", () => {
    it("parses renames with status RENAMED and display path old → new", () => {
      const renameDiff = `diff --git a/old_controller.py b/new_controller.py
similarity index 100%
rename from old_controller.py
rename to new_controller.py`;

      const files = parseUnifiedDiff(renameDiff);
      expect(files).toHaveLength(1);
      expect(files[0].status).toBe("RENAMED");
      expect(files[0].path).toBe("old_controller.py → new_controller.py");
    });

    it("parses paths containing spaces enclosed in quotes", () => {
      const spaceDiff = `diff --git "a/src/components/My Document.tsx" "b/src/components/My Document.tsx"
index 1234567..89abcdef 100644
--- "a/src/components/My Document.tsx"
+++ "b/src/components/My Document.tsx"
@@ -1,3 +1,3 @@
-const title = "Old";
+const title = "New with spaces";`;

      const files = parseUnifiedDiff(spaceDiff);
      expect(files).toHaveLength(1);
      expect(files[0].path).toBe("src/components/My Document.tsx");
      expect(files[0].additions).toBe(1);
      expect(files[0].deletions).toBe(1);
    });

    it("identifies binary files and renders dedicated binary banner", () => {
      const binaryDiff = `diff --git a/assets/brand_logo.png b/assets/brand_logo.png
new file mode 100644
Binary files /dev/null and b/assets/brand_logo.png differ`;

      const files = parseUnifiedDiff(binaryDiff);
      expect(files).toHaveLength(1);
      expect(files[0].status).toBe("NEW");
      expect(files[0].isBinary).toBe(true);

      render(<DiffViewer diffText={binaryDiff} diffStat={null} />);
      expect(
        screen.getByText("Binary file — diff not rendered inline"),
      ).toBeInTheDocument();
      expect(screen.getByText("BINARY")).toBeInTheDocument();
    });

    it("incorporates files listed in rawStat manifest even if text diff is absent", () => {
      const statManifest = `Changed files (ignored files excluded):
A\tassets/icon.png
R100\told_doc.md\tnew_doc.md
M\tsrc/config.json`;

      const files = parseUnifiedDiff("", statManifest);
      expect(files).toHaveLength(3);
      expect(
        files.some((f) => f.path === "assets/icon.png" && f.status === "NEW"),
      ).toBe(true);
      expect(
        files.some(
          (f) => f.path === "old_doc.md → new_doc.md" && f.status === "RENAMED",
        ),
      ).toBe(true);
      expect(
        files.some(
          (f) => f.path === "src/config.json" && f.status === "MODIFIED",
        ),
      ).toBe(true);
    });
  });

  describe("P2: Build frontdoor capability gate", () => {
    it.each(["approved", "pending", "stale"] as const)(
      "requires the current approved plan and an explicit launch (%s)",
      async (scenario) => {
        vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("test-csrf");
        vi.spyOn(runtimeApi, "listRepositories").mockResolvedValue({
          items: [mockRepo],
        });
        vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue(
          mockConnectionAuthorized,
        );
        vi.spyOn(runtimeApi, "getCapabilities").mockResolvedValue(
          mockCapabilitiesAvailable,
        );
        vi.spyOn(runtimeApi, "getModels").mockResolvedValue(mockModels);
        const snapshot = structuredClone(FIXTURE_RUN_SNAPSHOT);
        snapshot.run.state =
          scenario === "pending" ? "AWAITING_APPROVAL" : "PLAN_APPROVED";
        vi.spyOn(api, "getRun").mockResolvedValue(snapshot);
        const launch = vi
          .spyOn(runtimeApi, "createCodingSession")
          .mockRejectedValue(new Error("Runner offline"));
        render(
          <MemoryRouter
            initialEntries={[
              `/app/build?mission=${snapshot.run.id}&plan=${scenario === "stale" ? "old-plan" : snapshot.current_plan!.id}`,
            ]}
          >
            <Routes>
              <Route path="/app/build" element={<BuildPage />} />
            </Routes>
          </MemoryRouter>,
        );
        const button = await screen.findByRole("button", {
          name: "Launch Session",
        });
        expect(launch).not.toHaveBeenCalled();
        if (scenario !== "approved") {
          expect(
            await screen.findByText(
              "Open the latest approved plan to start this build.",
            ),
          ).toBeVisible();
          expect(button).toBeDisabled();
          return;
        }
        await waitFor(() => expect(button).toBeEnabled());
        fireEvent.click(button);
        await waitFor(() =>
          expect(launch).toHaveBeenCalledWith(
            expect.objectContaining({
              repository_id: mockRepo.id,
              source_plan_id: snapshot.current_plan!.id,
            }),
          ),
        );
      },
    );

    it("disables task launch and warns when ChatGPT subscription is not authorized", async () => {
      vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("test-csrf");
      vi.spyOn(runtimeApi, "listRepositories").mockResolvedValue({
        items: [mockRepo],
      });
      vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue(
        mockConnectionUnauthorized,
      );
      vi.spyOn(runtimeApi, "getCapabilities").mockResolvedValue(
        mockCapabilitiesAvailable,
      );
      vi.spyOn(runtimeApi, "getModels").mockResolvedValue(mockModels);

      render(
        <MemoryRouter initialEntries={["/app/build"]}>
          <Routes>
            <Route path="/app/build" element={<BuildPage />} />
          </Routes>
        </MemoryRouter>,
      );

      // Auth Required pill in header
      await waitFor(() => {
        expect(screen.getByText("Auth Required")).toBeInTheDocument();
      });

      // Open New Session Modal
      fireEvent.click(screen.getByRole("button", { name: "New build" }));

      // Prerequisites Required alert is visible
      await waitFor(() => {
        expect(screen.getByText("Prerequisites Required")).toBeInTheDocument();
        expect(
          screen.getByText(
            /ChatGPT plan subscription must be authorized via official OAuth/i,
          ),
        ).toBeInTheDocument();
      });

      // Launch button is disabled
      const launchBtn = screen.getByRole("button", { name: "Launch Session" });
      expect(launchBtn).toBeDisabled();
    });

    it("disables task launch and warns when Codex CLI capability is unavailable", async () => {
      vi.spyOn(runtimeApi, "ensureSession").mockResolvedValue("test-csrf");
      vi.spyOn(runtimeApi, "listRepositories").mockResolvedValue({
        items: [mockRepo],
      });
      vi.spyOn(runtimeApi, "getConnectionStatus").mockResolvedValue(
        mockConnectionAuthorized,
      );
      vi.spyOn(runtimeApi, "getCapabilities").mockResolvedValue(
        mockCapabilitiesUnavailable,
      );
      vi.spyOn(runtimeApi, "getModels").mockResolvedValue(mockModels);

      render(
        <MemoryRouter initialEntries={["/app/build"]}>
          <Routes>
            <Route path="/app/build" element={<BuildPage />} />
          </Routes>
        </MemoryRouter>,
      );

      // Codex Unavailable pill in header
      await waitFor(() => {
        expect(screen.getByText("Codex Unavailable")).toBeInTheDocument();
      });

      // Open New Session Modal
      fireEvent.click(screen.getByRole("button", { name: "New build" }));

      await waitFor(() => {
        expect(screen.getByText("Prerequisites Required")).toBeInTheDocument();
        expect(
          screen.getByText(/Official Codex CLI is not installed/i),
        ).toBeInTheDocument();
      });

      const launchBtn = screen.getByRole("button", { name: "Launch Session" });
      expect(launchBtn).toBeDisabled();
    });
  });
});

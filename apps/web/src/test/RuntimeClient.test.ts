import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { runtimeApi } from "../api/runtimeClient";

describe("RuntimeClient API & Local Session Boundary", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    runtimeApi.setCsrfToken(null);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    runtimeApi.setCsrfToken(null);
  });

  it("bootstraps session and keeps CSRF token strictly in memory", async () => {
    const mockCsrf = "csrf-secret-token-12345";
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ csrf_token: mockCsrf, expires_at: new Date().toISOString() }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const token = await runtimeApi.ensureSession();
    expect(token).toBe(mockCsrf);
    expect(runtimeApi.getCsrfToken()).toBe(mockCsrf);

    // Verify credentials: include and loopback path
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/session"),
      expect.objectContaining({
        credentials: "include",
        method: "POST",
      })
    );
  });

  it("attaches X-Daftar-CSRF header on mutating requests", async () => {
    const mockCsrf = "csrf-in-memory-999";
    runtimeApi.setCsrfToken(mockCsrf);

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
      json: async () => ({
        id: "conv-1",
        title: "Database Architecture",
        model: "gpt-4o",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await runtimeApi.createConversation("Database Architecture", "gpt-4o");

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/conversations"),
      expect.objectContaining({
        method: "POST",
        headers: expect.any(Headers),
      })
    );

    const callHeaders = fetchMock.mock.calls[0][1].headers as Headers;
    expect(callHeaders.get("X-Daftar-CSRF")).toBe(mockCsrf);
  });

  it("sends chat message with Idempotency-Key header", async () => {
    runtimeApi.setCsrfToken("csrf-mock");
    const idempotencyKey = "custom-idempotency-key-001";

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        user_message_id: "user-msg-1",
        assistant_message_id: "asst-msg-1",
        stream_url: "/api/v1/runtime/chat/messages/asst-msg-1/stream",
        idempotent_replay: false,
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await runtimeApi.sendMessage("conv-1", "Explain B-Trees", idempotencyKey);

    expect(res.user_message_id).toBe("user-msg-1");
    expect(res.assistant_message_id).toBe("asst-msg-1");

    const callHeaders = fetchMock.mock.calls[0][1].headers as Headers;
    expect(callHeaders.get("Idempotency-Key")).toBe(idempotencyKey);
    expect(callHeaders.get("X-Daftar-CSRF")).toBe("csrf-mock");
  });

  it("submits tool approval decision with approve/deny", async () => {
    runtimeApi.setCsrfToken("csrf-mock");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        id: "approval-1",
        session_id: "session-1",
        request_method: "executeCommand",
        command: ["uv", "run", "pytest"],
        cwd: "/worktree/session-1",
        state: "APPROVED",
        decided_by: "local_operator",
        decided_at: new Date().toISOString(),
        reason: "Test suite execution",
        created_at: new Date().toISOString(),
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const res = await runtimeApi.decideToolApproval("approval-1", "approve");

    expect(res.state).toBe("APPROVED");
    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining("/tool-approvals/approval-1/decision"),
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ decision: "approve" }),
      })
    );
  });

  it("handles 409 concurrency limit on coding session creation truthfully", async () => {
    runtimeApi.setCsrfToken("csrf-mock");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 409,
      json: async () => ({
        error: {
          code: "CODING_CONCURRENCY_LIMIT",
          message: "Only one coding session may run at a time",
          request_id: "req-err-409",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runtimeApi.createCodingSession({
        repository_id: "repo-1",
        task: "Concurrent task",
        model: "gpt-4o",
        mode: "workspace_write",
      })
    ).rejects.toThrow("Only one coding session may run at a time");
  });

  it("handles 403 unapproved repository write truthfully", async () => {
    runtimeApi.setCsrfToken("csrf-mock");

    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 403,
      json: async () => ({
        error: {
          code: "REPOSITORY_WRITE_NOT_APPROVED",
          message: "Run the local approve-repository command before enabling writes",
          request_id: "req-err-403",
        },
      }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      runtimeApi.createCodingSession({
        repository_id: "repo-1",
        task: "Write task",
        model: "gpt-4o",
        mode: "workspace_write",
      })
    ).rejects.toThrow("Run the local approve-repository command before enabling writes");
  });
});

import type { components } from "@daftar/contracts";

export type CapabilityItem = components["schemas"]["CapabilityItem"];
export type RuntimeCapabilitiesResponse = components["schemas"]["RuntimeCapabilitiesResponse"];
export type ConnectionStatusResponse = components["schemas"]["ConnectionStatusResponse"];
export type RuntimeAccountResponse = components["schemas"]["RuntimeAccountResponse"];
export type ModelChoice = components["schemas"]["ModelChoice"];
export type ModelListResponse = components["schemas"]["ModelListResponse"];
export type ConversationResponse = components["schemas"]["ConversationResponse"];
export type ConversationListResponse = components["schemas"]["ConversationListResponse"];
export type ConversationDetailResponse = components["schemas"]["ConversationDetailResponse"];
export type ConversationCreate = components["schemas"]["ConversationCreate"];
export type ConversationRename = components["schemas"]["ConversationRename"];
export type ChatMessageResponse = components["schemas"]["ChatMessageResponse"];
export type ChatAcceptedResponse = components["schemas"]["ChatAcceptedResponse"];
export type RepositoryResponse = components["schemas"]["RepositoryResponse"];
export type RepositoryCreate = components["schemas"]["RepositoryCreate"];
export type CodingSessionResponse = components["schemas"]["CodingSessionResponse"];
export type CodingSessionCreate = components["schemas"]["CodingSessionCreate"];
export type ToolApprovalResponse = components["schemas"]["ToolApprovalResponse"];
export type ToolApprovalDecision = components["schemas"]["ToolApprovalDecision"];
export type UsageListResponse = components["schemas"]["UsageListResponse"];
export type UsageRecordResponse = components["schemas"]["UsageRecordResponse"];
export type LocalSessionResponse = components["schemas"]["LocalSessionResponse"];
export type AuthStartResponse = components["schemas"]["AuthStartResponse"];

export interface ChatStreamEvent {
  type:
    | "chat.snapshot"
    | "chat.delta"
    | "chat.heartbeat"
    | "chat.completed"
    | "chat.interrupted"
    | "chat.failed"
    | "chat.cancelled";
  message_id?: string;
  delta?: string;
  content?: string;
  error_code?: string;
  state?: string;
  [key: string]: unknown;
}

export interface CodingStreamEvent {
  id: string;
  session_id: string;
  seq: number;
  type:
    | "coding.session_started"
    | "coding.file_inspected"
    | "coding.edit_proposed"
    | "coding.edit_applied"
    | "coding.command_started"
    | "coding.command_completed"
    | "coding.test_started"
    | "coding.test_completed"
    | "coding.approval_required"
    | "coding.approval_resolved"
    | "coding.agent_message_delta"
    | "coding.session_failed"
    | "coding.session_finished"
    | "coding.session_cancelled";
  payload: Record<string, unknown>;
  occurred_at: string;
}

export function resolveRuntimeBase(): string {
  if (typeof import.meta !== "undefined" && import.meta.env?.VITE_RUNTIME_API_URL) {
    return import.meta.env.VITE_RUNTIME_API_URL;
  }
  if (typeof window !== "undefined" && window.location) {
    const { protocol, hostname } = window.location;
    if (hostname === "localhost" || hostname === "127.0.0.1") {
      return `${protocol}//localhost:8000/api/v1/runtime`;
    }
  }
  return "http://localhost:8000/api/v1/runtime";
}

export const RUNTIME_BASE = resolveRuntimeBase();

export class RuntimeApiError extends Error {
  public status: number;
  public code?: string;
  public requestId?: string;

  constructor(status: number, message: string, code?: string, requestId?: string) {
    super(message);
    this.name = "RuntimeApiError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
  }
}

class RuntimeClient {
  private csrfToken: string | null = null;
  private sessionPromise: Promise<string> | null = null;

  public setCsrfToken(token: string | null) {
    this.csrfToken = token;
  }

  public getCsrfToken(): string | null {
    return this.csrfToken;
  }

  /**
   * Initializes or refreshes the local HttpOnly session cookie and stores
   * the returned CSRF token strictly in memory.
   */
  public async ensureSession(forceFresh = false): Promise<string> {
    if (this.csrfToken && !forceFresh) {
      return this.csrfToken;
    }

    if (this.sessionPromise && !forceFresh) {
      return this.sessionPromise;
    }

    this.sessionPromise = (async () => {
      try {
        const res = await fetch(`${RUNTIME_BASE}/session`, {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json",
          },
        });

        if (!res.ok) {
          throw new RuntimeApiError(res.status, `Failed to bootstrap local session (${res.status})`);
        }

        const data = (await res.json()) as LocalSessionResponse;
        this.csrfToken = data.csrf_token;
        return data.csrf_token;
      } finally {
        this.sessionPromise = null;
      }
    })();

    return this.sessionPromise;
  }

  private async request<T>(
    path: string,
    options: RequestInit = {},
    requiresCsrf = false
  ): Promise<T> {
    const url = `${RUNTIME_BASE}${path}`;
    const headers = new Headers(options.headers || {});

    if (requiresCsrf) {
      const token = await this.ensureSession();
      headers.set("X-Daftar-CSRF", token);
    }

    if (!headers.has("Content-Type") && options.body && typeof options.body === "string") {
      headers.set("Content-Type", "application/json");
    }

    let res: Response;
    try {
      res = await fetch(url, {
        ...options,
        credentials: "include",
        headers,
      });
    } catch (err) {
      throw new RuntimeApiError(0, `Network connection failed: ${(err as Error).message}`);
    }

    if (res.status === 204) {
      return undefined as unknown as T;
    }

    if (!res.ok) {
      let code: string | undefined;
      let message = `Request failed with HTTP status ${res.status}`;
      let requestId: string | undefined;

      try {
        const json = await res.json();
        if (json.error) {
          code = json.error.code;
          message = json.error.message || message;
          requestId = json.error.request_id;
        } else if (json.detail) {
          message = String(json.detail);
        }
      } catch {
        // Response was not JSON
      }

      // If CSRF or session expired, clear token
      if (res.status === 403 && (code === "CSRF_TOKEN_INVALID" || code === "LOCAL_SESSION_EXPIRED")) {
        this.csrfToken = null;
      }

      throw new RuntimeApiError(res.status, message, code, requestId);
    }

    return (await res.json()) as T;
  }

  // Capabilities
  public async getCapabilities(): Promise<RuntimeCapabilitiesResponse> {
    return this.request<RuntimeCapabilitiesResponse>("/capabilities");
  }

  // Connection & OAuth
  public async getConnectionStatus(): Promise<ConnectionStatusResponse> {
    return this.request<ConnectionStatusResponse>("/connection");
  }

  public async startAuth(
    accountId?: string | null,
    openSystemBrowser = true
  ): Promise<AuthStartResponse> {
    return this.request<AuthStartResponse>(
      "/auth/start",
      {
        method: "POST",
        body: JSON.stringify({
          account_id: accountId || null,
          open_system_browser: openSystemBrowser,
        }),
      },
      true
    );
  }

  public async disconnectAuth(
    accountId: string
  ): Promise<{ disconnected: boolean; remote_revocation_confirmed: boolean }> {
    return this.request<{ disconnected: boolean; remote_revocation_confirmed: boolean }>(
      `/auth/${accountId}/disconnect`,
      {
        method: "POST",
      },
      true
    );
  }

  // Models
  public async getModels(): Promise<ModelListResponse> {
    return this.request<ModelListResponse>("/models");
  }

  // Chat Conversations
  public async listConversations(): Promise<ConversationListResponse> {
    return this.request<ConversationListResponse>("/conversations");
  }

  public async createConversation(
    title: string,
    model: string
  ): Promise<ConversationResponse> {
    return this.request<ConversationResponse>(
      "/conversations",
      {
        method: "POST",
        body: JSON.stringify({ title, model }),
      },
      true
    );
  }

  public async getConversation(conversationId: string): Promise<ConversationDetailResponse> {
    return this.request<ConversationDetailResponse>(`/conversations/${conversationId}`);
  }

  public async renameConversation(
    conversationId: string,
    title: string
  ): Promise<ConversationResponse> {
    return this.request<ConversationResponse>(
      `/conversations/${conversationId}`,
      {
        method: "PATCH",
        body: JSON.stringify({ title }),
      },
      true
    );
  }

  public async deleteConversation(conversationId: string): Promise<void> {
    return this.request<void>(
      `/conversations/${conversationId}`,
      {
        method: "DELETE",
      },
      true
    );
  }

  public async sendMessage(
    conversationId: string,
    content: string,
    idempotencyKey: string = crypto.randomUUID()
  ): Promise<ChatAcceptedResponse> {
    return this.request<ChatAcceptedResponse>(
      `/conversations/${conversationId}/messages`,
      {
        method: "POST",
        headers: {
          "Idempotency-Key": idempotencyKey,
        },
        body: JSON.stringify({ content }),
      },
      true
    );
  }

  public async cancelChatMessage(messageId: string): Promise<{ cancellation_requested: boolean }> {
    return this.request<{ cancellation_requested: boolean }>(
      `/chat/messages/${messageId}/cancel`,
      {
        method: "POST",
      },
      true
    );
  }

  /**
   * Opens an EventSource stream for a streaming chat message.
   * Returns a cleanup function that closes the stream.
   */
  public subscribeChatMessage(
    streamUrl: string,
    onEvent: (event: ChatStreamEvent) => void,
    onError?: (err: Error, isReconnecting: boolean) => void
  ): () => void {
    let fullUrl = streamUrl;
    if (!fullUrl.startsWith("http")) {
      const baseOrigin = new URL(RUNTIME_BASE).origin;
      fullUrl = `${baseOrigin}${streamUrl.startsWith("/") ? "" : "/"}${streamUrl}`;
    }
    const eventSource = new EventSource(fullUrl, { withCredentials: true });

    const handleEvent = (type: ChatStreamEvent["type"]) => (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        onEvent({ ...data, type });
      } catch {
        onEvent({ type, content: e.data });
      }
    };

    const eventTypes: ChatStreamEvent["type"][] = [
      "chat.snapshot",
      "chat.delta",
      "chat.heartbeat",
      "chat.completed",
      "chat.interrupted",
      "chat.failed",
      "chat.cancelled",
    ];

    eventTypes.forEach((type) => {
      eventSource.addEventListener(type, handleEvent(type) as EventListener);
    });

    eventSource.onerror = (_e) => {
      const isReconnecting = eventSource.readyState === EventSource.CONNECTING;
      if (onError) {
        onError(new Error("Chat SSE connection closed or interrupted"), isReconnecting);
      }
    };

    return () => {
      eventSource.close();
    };
  }

  // Repositories
  public async listRepositories(): Promise<{ items: RepositoryResponse[] }> {
    return this.request<{ items: RepositoryResponse[] }>("/repositories");
  }

  public async createRepository(path: string): Promise<RepositoryResponse> {
    return this.request<RepositoryResponse>(
      "/repositories",
      {
        method: "POST",
        body: JSON.stringify({ path }),
      },
      true
    );
  }

  public async removeRepository(repositoryId: string): Promise<void> {
    return this.request<void>(
      `/repositories/${repositoryId}`,
      {
        method: "DELETE",
      },
      true
    );
  }

  // Coding Sessions (Build)
  public async createCodingSession(
    payload: CodingSessionCreate
  ): Promise<CodingSessionResponse> {
    return this.request<CodingSessionResponse>(
      "/coding-sessions",
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
      true
    );
  }

  public async getCodingSession(sessionId: string): Promise<CodingSessionResponse> {
    return this.request<CodingSessionResponse>(`/coding-sessions/${sessionId}`);
  }

  public async cancelCodingSession(
    sessionId: string
  ): Promise<{ cancellation_requested: boolean }> {
    return this.request<{ cancellation_requested: boolean }>(
      `/coding-sessions/${sessionId}/cancel`,
      {
        method: "POST",
      },
      true
    );
  }

  public async stopAllCodingSessions(): Promise<{ stop_requested: boolean }> {
    return this.request<{ stop_requested: boolean }>(
      "/coding-sessions/stop-all",
      {
        method: "POST",
      },
      true
    );
  }

  /**
   * Subscribes to coding events with sequence tracking.
   * Uses native EventSource with credentials.
   */
  public subscribeCodingEvents(
    sessionId: string,
    afterSeq = 0,
    onEvent: (event: CodingStreamEvent) => void,
    onError?: (err: Error, isReconnecting: boolean) => void
  ): () => void {
    const url = `${RUNTIME_BASE}/coding-sessions/${sessionId}/events?after_seq=${afterSeq}`;
    const eventSource = new EventSource(url, { withCredentials: true });

    const handleMessage = (e: MessageEvent) => {
      try {
        const data = JSON.parse(e.data);
        const seq = e.lastEventId ? parseInt(e.lastEventId, 10) : data.seq;
        onEvent({
          id: data.id || `evt-${seq}`,
          session_id: data.session_id || sessionId,
          seq,
          type: (e.type as CodingStreamEvent["type"]) || data.type,
          payload: data.payload || {},
          occurred_at: data.occurred_at || new Date().toISOString(),
        });
      } catch {
        // Non-JSON or heartbeat
      }
    };

    const eventNames = [
      "coding.session_started",
      "coding.file_inspected",
      "coding.edit_proposed",
      "coding.edit_applied",
      "coding.command_started",
      "coding.command_completed",
      "coding.test_started",
      "coding.test_completed",
      "coding.approval_required",
      "coding.approval_resolved",
      "coding.agent_message_delta",
      "coding.session_failed",
      "coding.session_finished",
      "coding.session_cancelled",
    ];

    eventNames.forEach((name) => {
      eventSource.addEventListener(name, handleMessage);
    });

    eventSource.onerror = () => {
      const isReconnecting = eventSource.readyState === EventSource.CONNECTING;
      if (onError) {
        onError(new Error("Coding event stream disconnected"), isReconnecting);
      }
    };

    return () => {
      eventSource.close();
    };
  }

  // Approvals
  public async listToolApprovals(sessionId: string): Promise<ToolApprovalResponse[]> {
    return this.request<ToolApprovalResponse[]>(`/coding-sessions/${sessionId}/approvals`);
  }

  public async decideToolApproval(
    approvalId: string,
    decision: "approve" | "deny"
  ): Promise<ToolApprovalResponse> {
    return this.request<ToolApprovalResponse>(
      `/tool-approvals/${approvalId}/decision`,
      {
        method: "POST",
        body: JSON.stringify({ decision }),
      },
      true
    );
  }

  // Usage Audit
  public async getUsage(): Promise<UsageListResponse> {
    return this.request<UsageListResponse>("/usage");
  }
}

export const runtimeApi = new RuntimeClient();

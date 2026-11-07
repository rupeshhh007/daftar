import type {
  AgentRosterResponse,
  ApprovalDecisionRequest,
  ApprovalResponse,
  HealthResponse,
  PlanHistoryResponse,
  ProjectCreate,
  ProjectDetailResponse,
  ProjectListResponse,
  ProjectResponse,
  RunCreate,
  RunListResponse,
  RunSnapshotResponse,
} from "../types";
import { sessionExpired, teamHeaders } from "./teamClient";
import { withRequestDeadline } from "./requestDeadline";

const API_BASE = import.meta.env.VITE_API_URL || "/api/v1";

export class ApiClientError extends Error {
  public status: number;
  public code?: string;
  public requestId?: string;
  public isPhaseBNotImplemented: boolean;

  constructor(
    status: number,
    message: string,
    code?: string,
    requestId?: string,
  ) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.isPhaseBNotImplemented =
      status === 501 || code === "PHASE_B_NOT_IMPLEMENTED";
  }
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  return withRequestDeadline(async (signal) => {
    const url = `${API_BASE}${path}`;
    const headers = new Headers({
      ...teamHeaders(),
      ...Object.fromEntries(new Headers(options.headers || {})),
    });

    if (
      !headers.has("Content-Type") &&
      options.body &&
      typeof options.body === "string"
    ) {
      headers.set("Content-Type", "application/json");
    }

    let res: Response;
    try {
      res = await fetch(url, { ...options, signal, credentials: "include", headers });
    } catch (err) {
      throw new ApiClientError(
        0,
        `Network connection failed: ${(err as Error).message}`,
      );
    }

    if (!res.ok) {
      if (res.status === 401) sessionExpired();
      let errorDetail: { code?: string; message?: string; request_id?: string } =
        {};
      try {
        const json = await res.json();
        if (json.error) {
          errorDetail = json.error;
        } else if (json.detail) {
          errorDetail = { message: String(json.detail) };
        }
      } catch {
        // Body not JSON
      }

      throw new ApiClientError(
        res.status,
        errorDetail.message || `Request failed with HTTP status ${res.status}`,
        errorDetail.code,
        errorDetail.request_id,
      );
    }

    return (await res.json()) as T;
  }, options.signal);
}

export const api = {
  // System Health
  async health(): Promise<HealthResponse> {
    return request<HealthResponse>("/health");
  },

  // Projects
  async listProjects(): Promise<ProjectListResponse> {
    return request<ProjectListResponse>("/projects");
  },

  async createProject(payload: ProjectCreate): Promise<ProjectResponse> {
    return request<ProjectResponse>("/projects", {
      method: "POST",
      body: JSON.stringify(payload),
    });
  },

  async getProject(projectId: string): Promise<ProjectDetailResponse> {
    return request<ProjectDetailResponse>(`/projects/${projectId}`);
  },

  // Agents
  async getAgents(projectId: string): Promise<AgentRosterResponse> {
    return request<AgentRosterResponse>(`/projects/${projectId}/agents`);
  },

  // Missions & Runs
  async listRuns(projectId: string): Promise<RunListResponse> {
    return request<RunListResponse>(`/projects/${projectId}/runs`);
  },

  async createRun(
    projectId: string,
    payload: RunCreate,
    idempotencyKey: string = crypto.randomUUID(),
  ): Promise<RunSnapshotResponse> {
    return request<RunSnapshotResponse>(`/projects/${projectId}/runs`, {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
  },

  async getRun(runId: string): Promise<RunSnapshotResponse> {
    return request<RunSnapshotResponse>(`/runs/${runId}`);
  },

  async getPlans(runId: string): Promise<PlanHistoryResponse> {
    return request<PlanHistoryResponse>(`/runs/${runId}/plans`);
  },

  async cancelRun(runId: string): Promise<RunSnapshotResponse> {
    return request<RunSnapshotResponse>(`/runs/${runId}/cancel`, {
      method: "POST",
    });
  },

  // Approvals (Phase B contract)
  async decideApproval(
    approvalId: string,
    payload: ApprovalDecisionRequest,
    idempotencyKey: string = crypto.randomUUID(),
  ): Promise<ApprovalResponse> {
    return request<ApprovalResponse>(`/approvals/${approvalId}/decisions`, {
      method: "POST",
      headers: {
        "Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify(payload),
    });
  },
};

import type { components } from "@daftar/contracts";
import { withRequestDeadline } from "./requestDeadline";

export type AuthSession = components["schemas"]["AuthSessionResponse"];
export type TeamWorkspace = components["schemas"]["WorkspaceResponse"];
export type WorkspaceDetail = components["schemas"]["WorkspaceDetail"];
export type InvitationCreated = components["schemas"]["InvitationCreated"];

export const isTeamMode = () => import.meta.env.VITE_TEAM_MODE === "true";
const base = import.meta.env.VITE_API_URL || "/api/v1";
let csrf: string | null = null;
let workspace: string | null = null;

export function setTeamCredentials(
  token: string | null,
  workspaceId: string | null,
) {
  csrf = token;
  workspace = workspaceId;
}

export function teamHeaders(): Record<string, string> {
  return {
    ...(csrf ? { "X-Daftar-CSRF": csrf } : {}),
    ...(workspace ? { "X-Daftar-Workspace": workspace } : {}),
  };
}

export function sessionExpired() {
  window.dispatchEvent(new Event("daftar:session-expired"));
}

export class TeamRequestError extends Error {
  constructor(
    message: string,
    public readonly code: string,
    public readonly retryAfter: number | null,
  ) {
    super(message);
    this.name = "TeamRequestError";
  }
}

export async function teamRequest<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  return withRequestDeadline(async (signal) => {
    const response = await fetch(`${base}${path}`, {
      signal,
      method,
      credentials: "include",
      headers: {
        ...teamHeaders(),
        ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
    if (!response.ok) {
      if (response.status === 401) sessionExpired();
      const payload = await response.json().catch(() => null);
      const retry = Number(response.headers.get("Retry-After"));
      throw new TeamRequestError(
        payload?.error?.message || "The request failed. Try again.",
        payload?.error?.code || (response.status >= 500 ? "SERVICE_UNAVAILABLE" : "REQUEST_FAILED"),
        response.status === 429
          ? Number.isFinite(retry) && retry > 0
            ? Math.min(retry, 3600)
            : 60
          : null,
      );
    }
    if (response.status === 204) return undefined as T;
    return response.json() as Promise<T>;
  });
}

const request = teamRequest;

export const teamApi = {
  signInOptions: () =>
    request<components["schemas"]["SignInOptions"]>("/auth/options"),
  githubSignIn: (returnTo = "/app") =>
    request<components["schemas"]["OAuthStart"]>("/auth/github", "POST", {
      return_to: returnTo,
    }),
  session: () => request<AuthSession>("/auth/session"),
  sendCode: (email: string, returnTo = "/app") =>
    request("/auth/code", "POST", { email, return_to: returnTo }),
  verifyCode: (email: string, code: string) =>
    request<AuthSession>("/auth/verify", "POST", { email, code }),
  logout: (all = false) =>
    request<void>(all ? "/auth/logout-all" : "/auth/logout", "POST"),
  createWorkspace: (name: string) =>
    request<TeamWorkspace>("/workspaces", "POST", { name }),
  workspace: (id: string) => request<WorkspaceDetail>(`/workspaces/${id}`),
  invite: (id: string, email: string) =>
    request<InvitationCreated>(`/workspaces/${id}/invitations`, "POST", {
      email,
    }),
  previewInvitation: (token: string) =>
    request<components["schemas"]["InvitationPreview"]>("/invitations/preview", "POST", { token }),
  accept: (token: string) =>
    request<TeamWorkspace>("/invitations/accept", "POST", { token }),
  revoke: (id: string, invitationId: string) =>
    request<void>(`/workspaces/${id}/invitations/${invitationId}`, "DELETE"),
  remove: (id: string, userId: string) =>
    request<void>(`/workspaces/${id}/members/${userId}`, "DELETE"),
};

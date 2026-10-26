import type { components } from "@daftar/contracts";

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

async function request<T>(
  path: string,
  method = "GET",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${base}${path}`, {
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
    throw new Error(
      payload?.error?.message || "The request failed. Try again.",
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export const teamApi = {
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
  accept: (token: string) =>
    request<TeamWorkspace>("/invitations/accept", "POST", { token }),
  revoke: (id: string, invitationId: string) =>
    request<void>(`/workspaces/${id}/invitations/${invitationId}`, "DELETE"),
  remove: (id: string, userId: string) =>
    request<void>(`/workspaces/${id}/members/${userId}`, "DELETE"),
};

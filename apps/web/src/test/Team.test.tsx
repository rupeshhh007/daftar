import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  teamApi,
  teamHeaders,
  setTeamCredentials,
  type AuthSession,
  type WorkspaceDetail,
  TeamRequestError,
} from "../api/teamClient";
import { AuthProvider } from "../context/AuthContext";
import { AuthGate } from "../components/AuthGate";
import { githubApi } from "../api/githubClient";
import { TeamPage } from "../pages/TeamPage";
import { consumeOAuthReturn, markOAuthDeparture } from "../api/authNavigation";

const signed: AuthSession = {
  mode: "hosted",
  user: { id: "owner-1", email: "owner@example.com" },
  csrf_token: "csrf-memory-only",
  expires_at: "2099-10-26T20:00:00Z",
  workspaces: [{ id: "workspace-1", name: "Hack team", role: "owner" }],
};
const detail: WorkspaceDetail = {
  workspace: signed.workspaces![0],
  members: [
    { id: "owner-1", email: "owner@example.com", role: "owner" },
    { id: "member-1", email: "member@example.com", role: "member" },
  ],
  invitations: [],
};
function open(
  children: React.ReactNode = <div>Private project data</div>,
  path = "/app",
) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <AuthProvider enabled>
        <AuthGate>{children}</AuthGate>
      </AuthProvider>
    </MemoryRouter>,
  );
}

describe("Team accounts", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
      clear: () => values.clear(),
      toJSON: () => Object.fromEntries(values),
    });
    setTeamCredentials(null, null);
    const retryValues = new Map<string, string>();
    vi.stubGlobal("sessionStorage", {
      getItem: (key: string) => retryValues.get(key) ?? null,
      setItem: (key: string, value: string) => retryValues.set(key, value),
      removeItem: (key: string) => retryValues.delete(key),
    });
    vi.spyOn(teamApi, "signInOptions").mockResolvedValue({ github: false });
    vi.spyOn(githubApi, "status").mockResolvedValue({
      configured: false,
      connected: false,
    });
    vi.spyOn(teamApi, "session").mockResolvedValue(signed);
    vi.spyOn(teamApi, "workspace").mockResolvedValue(detail);
  });
  afterEach(() => vi.unstubAllGlobals());

  it("consumes the non-secret OAuth navigation marker once without a reload loop", () => {
    expect(consumeOAuthReturn()).toBe(false);
    markOAuthDeparture();
    expect(consumeOAuthReturn()).toBe(true);
    expect(consumeOAuthReturn()).toBe(false);
    expect(teamHeaders()).toEqual({});
  });

  it("recovers a temporary network loss without signing in or clicking Retry", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(teamApi.session).mockRejectedValueOnce(new TypeError("Failed to fetch"));
      open();
      await act(async () => { await Promise.resolve(); });
      expect(screen.getByText("Connection unavailable.")).toBeVisible();
      expect(screen.queryByText("Private project data")).not.toBeInTheDocument();
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByText("Private project data")).toBeVisible();
      expect(teamApi.session).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not trap an authenticated user behind a stale failed callback URL", async () => {
    open(undefined, "/app?signin=failed");
    expect(await screen.findByText("Private project data")).toBeVisible();
    expect(
      screen.queryByRole("heading", { name: "Sign in" }),
    ).not.toBeInTheDocument();
  });

  it("offers another sign-in attempt after a provider failure without blaming an email link", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({
      mode: "hosted",
      user: null,
      workspaces: [],
    });
    open(undefined, "/app?signin=failed");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Sign-in couldn’t finish. Please try signing in again.",
    );
  });

  it("honors email retry limits across remounts while keeping GitHub sign-in available", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({
      mode: "hosted",
      user: null,
      workspaces: [],
    });
    vi.mocked(teamApi.signInOptions).mockResolvedValue({ github: true });
    const send = vi
      .spyOn(teamApi, "sendCode")
      .mockRejectedValue(
        new TeamRequestError("Email service limit", "AUTH_EMAIL_LIMIT", 120),
      );
    const clock = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const first = open();
    fireEvent.change(await screen.findByLabelText("Email"), {
      target: { value: "owner@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email sign-in link" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Email service limit",
    );
    expect(
      screen.getByRole("button", { name: "Email sign-in link" }),
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Continue with GitHub" }),
    ).toBeEnabled();
    expect(screen.getByRole("status")).toHaveTextContent("Retry in 2:00");
    first.unmount();
    const second = open();
    expect(
      await screen.findByRole("button", { name: "Email sign-in link" }),
    ).toBeDisabled();
    expect(send).toHaveBeenCalledTimes(1);
    second.unmount();
    clock.mockReturnValue(1_800_000_121_000);
    open();
    expect(
      await screen.findByRole("button", { name: "Email sign-in link" }),
    ).toBeEnabled();
  });

  it("does not offer GitHub before the server enables it", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({
      mode: "hosted",
      user: null,
      workspaces: [],
    });
    open();
    await screen.findByLabelText("Email");
    expect(
      screen.queryByRole("button", { name: "Continue with GitHub" }),
    ).not.toBeInTheDocument();
  });

  it("waits for the email link to complete before rendering projects and retains no login credential in storage", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({
      mode: "hosted",
      user: null,
      workspaces: [],
    });
    const send = vi
      .spyOn(teamApi, "sendCode")
      .mockResolvedValue({ accepted: true });
    open();
    expect(
      await screen.findByRole("heading", { name: "Sign in" }),
    ).toBeVisible();
    expect(screen.queryByText("Private project data")).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Email"), {
      target: { value: "owner@example.com" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Email sign-in link" }));
    expect(
      await screen.findByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    expect(send).toHaveBeenCalledWith("owner@example.com", "/app");
    expect(screen.queryByText("Private project data")).not.toBeInTheDocument();
    vi.mocked(teamApi.session).mockResolvedValue(signed);
    fireEvent.click(screen.getByRole("button", { name: "Check sign-in" }));
    expect(await screen.findByText("Private project data")).toBeVisible();
    expect(JSON.stringify(localStorage)).not.toContain("csrf-memory-only");
    expect(teamHeaders()["X-Daftar-CSRF"]).toBe("csrf-memory-only");
    act(() => window.dispatchEvent(new Event("daftar:session-expired")));
    expect(screen.queryByText("Private project data")).not.toBeInTheDocument();
    expect(teamHeaders()).toEqual({});
  });

  it("creates the first workspace before exposing project content", async () => {
    vi.mocked(teamApi.session)
      .mockResolvedValueOnce({ ...signed, workspaces: [] })
      .mockResolvedValue(signed);
    const create = vi
      .spyOn(teamApi, "createWorkspace")
      .mockResolvedValue(signed.workspaces![0]);
    open();
    expect(
      await screen.findByRole("heading", { name: "Create workspace" }),
    ).toBeVisible();
    fireEvent.change(screen.getByLabelText("Workspace name"), {
      target: { value: "Hack team" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Create workspace" }));
    expect(await screen.findByText("Private project data")).toBeVisible();
    expect(create).toHaveBeenCalledWith("Hack team");
    expect(teamHeaders()["X-Daftar-Workspace"]).toBe("workspace-1");
  });

  it("creates an email-bound invitation link with the token in the fragment", async () => {
    const invite = vi.spyOn(teamApi, "invite").mockResolvedValue({
      id: "invite-1",
      email: "new@example.com",
      token: "a".repeat(43),
      expires_at: "2099-10-27T00:00:00Z",
      accepted_at: null,
      revoked_at: null,
    });
    open(<TeamPage />, "/app/team");
    const field = await screen.findByLabelText("Invite by email");
    fireEvent.change(field, { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Create invite" }));
    expect(await screen.findByLabelText("Invitation link")).toHaveValue(
      `${window.location.origin}/join#${"a".repeat(43)}`,
    );
    expect(invite).toHaveBeenCalledWith("workspace-1", "new@example.com");
    expect(JSON.stringify(localStorage)).not.toContain("a".repeat(43));
  });

  it("hides owner controls from a member", async () => {
    const memberSession: AuthSession = {
      ...signed,
      workspaces: [{ ...signed.workspaces![0], role: "member" }],
    };
    vi.mocked(teamApi.session).mockResolvedValue(memberSession);
    vi.mocked(teamApi.workspace).mockResolvedValue({
      ...detail,
      workspace: memberSession.workspaces![0],
    });
    open(<TeamPage />, "/app/team");
    await screen.findByText("member@example.com");
    expect(
      screen.queryByRole("button", { name: "Create invite" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /Remove / }),
    ).not.toBeInTheDocument();
  });

  it("fails visibly when the frontend and server modes disagree", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({
      mode: "local",
      workspaces: [],
    });
    open();
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "server is running in local mode",
    );
    expect(screen.queryByText("Private project data")).not.toBeInTheDocument();
  });

  it("does not expose the local runner through a hosted account", async () => {
    open(undefined, "/app/chat");
    expect(
      await screen.findByText("Team chat is not available yet."),
    ).toBeVisible();
    expect(screen.queryByText("Private project data")).not.toBeInTheDocument();
  });
});

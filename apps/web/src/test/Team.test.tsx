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

  it.each([new TypeError("Failed to fetch"), new TeamRequestError("Waking up", "SERVICE_UNAVAILABLE", null)])("recovers a temporary outage without signing in or clicking Retry (%s)", async (failure) => {
    vi.useFakeTimers();
    try {
      vi.mocked(teamApi.session).mockRejectedValueOnce(failure);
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

  it("stops incomplete invitations before requesting a sign-in email", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({ mode:"hosted", user:null, workspaces:[] });
    open(undefined, "/join#short");
    expect(await screen.findByRole("alert")).toHaveTextContent("incomplete");
    expect(screen.queryByLabelText("Email")).toBeNull();
  });

  it("lets a visitor retry unavailable sign-in options", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({ mode:"hosted", user:null, workspaces:[] });
    vi.mocked(teamApi.signInOptions).mockRejectedValueOnce(new Error()).mockResolvedValue({ github:true });
    open();
    fireEvent.click(await screen.findByRole("button", {name:"Retry sign-in options"}));
    expect(await screen.findByText("Continue with GitHub")).toBeVisible();
  });

  it("uses the supported auth destination when signing in from a deep Office URL", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({ mode: "hosted", user: null, workspaces: [] });
    vi.mocked(teamApi.signInOptions).mockResolvedValue({ github: true });
    const start = vi.spyOn(teamApi, "githubSignIn").mockRejectedValue(new Error("Fixture stops before navigation"));
    open(undefined, "/app/projects/project/office?runId=mission");
    fireEvent.click(await screen.findByRole("button", { name: "Continue with GitHub" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Fixture stops before navigation");
    expect(start).toHaveBeenCalledWith("/app");
  });

  it("labels the active sign-in method and recovers after a GitHub failure", async () => {
    vi.mocked(teamApi.session).mockResolvedValue({ mode: "hosted", user: null, workspaces: [] });
    vi.mocked(teamApi.signInOptions).mockResolvedValue({ github: true });
    let fail!: (error: Error) => void;
    vi.spyOn(teamApi, "githubSignIn").mockImplementation(() => new Promise((_resolve, reject) => { fail = reject; }));
    open();
    fireEvent.click(await screen.findByRole("button", { name: "Continue with GitHub" }));
    expect(screen.getByRole("button", { name: "Opening GitHub…" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Email sign-in link" })).toBeDisabled();
    expect(screen.queryByText("Sending…")).not.toBeInTheDocument();
    await act(async () => fail(new Error("Sign-in unavailable")));
    expect(screen.getByRole("alert")).toHaveTextContent("Sign-in unavailable");
    expect(screen.getByRole("button", { name: "Continue with GitHub" })).toBeEnabled();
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
    expect(screen.getByRole("timer")).toHaveTextContent("2:00");
    expect(screen.getByRole("status")).toHaveTextContent("or continue with GitHub now.");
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

  it("previews the named workspace before joining and never joins during preview", async () => {
    const preview = vi.spyOn(teamApi, "previewInvitation").mockResolvedValue({ workspace_name: "Hackathon teammates", expires_at: "2099-11-04T00:00:00Z", already_member: false });
    const accept = vi.spyOn(teamApi, "accept").mockResolvedValue(signed.workspaces![0]);
    open(undefined, `/join#${"a".repeat(43)}`);
    expect(await screen.findByRole("heading", { name: "Hackathon teammates" })).toBeVisible();
    expect(preview).toHaveBeenCalledWith("a".repeat(43));
    expect(accept).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Accept invitation" }));
    expect(await screen.findByText("Private project data")).toBeVisible();
    expect(accept).toHaveBeenCalledWith("a".repeat(43));
  });

  it("blocks joining an unavailable invitation and lets the user check again", async () => {
    const preview = vi.spyOn(teamApi, "previewInvitation").mockRejectedValueOnce(new Error("Invitation belongs to a different email")).mockResolvedValueOnce({ workspace_name: "Recovered invite", expires_at: "2099-11-04T00:00:00Z", already_member: false });
    open(undefined, `/join#${"b".repeat(43)}`);
    expect(await screen.findByRole("alert")).toHaveTextContent("different email");
    expect(screen.getByRole("button", { name: "Accept invitation" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Check invitation again" }));
    expect(await screen.findByRole("heading", { name: "Recovered invite" })).toBeVisible();
    expect(preview).toHaveBeenCalledTimes(2);
  });

  it("refreshes teammate membership without a page reload", async () => {
    vi.useFakeTimers();
    try {
      vi.mocked(teamApi.workspace).mockResolvedValueOnce(detail).mockResolvedValue({ ...detail, members: [detail.members[0]] });
      open(<TeamPage />, "/app/team");
      await act(async () => {});
      expect(screen.getByText("member@example.com")).toBeVisible();
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.queryByText("member@example.com")).not.toBeInTheDocument();
    } finally { vi.useRealTimers(); }
  });

  it("ignores an old invitation result after switching workspace", async () => {
    const other = { id: "workspace-2", name: "Second team", role: "owner" as const };
    vi.mocked(teamApi.session).mockResolvedValue({ ...signed, workspaces: [...signed.workspaces!, other] });
    vi.mocked(teamApi.workspace).mockImplementation(async id => id === other.id ? { workspace: other, members: [], invitations: [] } : detail);
    let finish!: (value: Awaited<ReturnType<typeof teamApi.invite>>) => void;
    vi.spyOn(teamApi, "invite").mockImplementationOnce(() => new Promise(resolve => { finish = resolve; }));
    open(<TeamPage />, "/app/team");
    fireEvent.change(await screen.findByLabelText("Invite by email"), { target: { value: "new@example.com" } });
    fireEvent.click(screen.getByRole("button", { name: "Create invite" }));
    fireEvent.click(screen.getByRole("combobox", { name: "Switch workspace" }));
    fireEvent.click(await screen.findByRole("option", { name: "Second team" }));
    await screen.findByRole("heading", { name: "Second team" });
    await act(async () => finish({ id: "old-invite", email: "new@example.com", token: "a".repeat(43), expires_at: "2099-11-04T00:00:00Z", accepted_at: null, revoked_at: null }));
    expect(screen.queryByLabelText("Invitation link")).not.toBeInTheDocument();
    expect(screen.queryByText("member@example.com")).not.toBeInTheDocument();
  });

  it("asks for an explicit removal action and supports cancellation", async () => {
    const remove = vi.spyOn(teamApi, "remove").mockResolvedValue();
    open(<TeamPage />, "/app/team");
    fireEvent.click(await screen.findByRole("button", { name: "Remove member@example.com" }));
    expect(screen.getByRole("dialog", { name: "Remove teammate" })).toBeVisible();
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Remove member@example.com" }));
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    await act(async () => {});
    expect(remove).toHaveBeenCalledWith("workspace-1", "member-1");
  });

  it("lets a member leave, then refreshes membership instead of keeping the old workspace", async () => {
    const member = { ...signed, user: { id: "member-1", email: "member@example.com" }, workspaces: [{ ...signed.workspaces![0], role: "member" as const }] };
    vi.mocked(teamApi.session).mockResolvedValueOnce(member).mockResolvedValue({ ...member, workspaces: [] });
    vi.mocked(teamApi.workspace).mockResolvedValue({ ...detail, workspace: member.workspaces[0] });
    const remove = vi.spyOn(teamApi, "remove").mockResolvedValue();
    open(<TeamPage />, "/app/team");
    fireEvent.click(await screen.findByRole("button", { name: "Leave workspace" }));
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(await screen.findByRole("heading", { name: "Create workspace" })).toBeVisible();
    expect(remove).toHaveBeenCalledWith("workspace-1", "member-1");
  });

  it("keeps invitation failures visible when a background team refresh succeeds", async () => {
    vi.useFakeTimers();
    try {
      vi.spyOn(teamApi, "invite").mockRejectedValue(new Error("Already a member"));
      open(<TeamPage />, "/app/team");
      await act(async () => {});
      fireEvent.change(screen.getByLabelText("Invite by email"), { target: { value: "member@example.com" } });
      fireEvent.click(screen.getByRole("button", { name: "Create invite" }));
      await act(async () => {});
      expect(screen.getByRole("alert")).toHaveTextContent("Already a member");
      await act(async () => { await vi.advanceTimersByTimeAsync(5000); });
      expect(screen.getByRole("alert")).toHaveTextContent("Already a member");
    } finally { vi.useRealTimers(); }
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

  it("allows signed-in users to reach the workspace chat surface", async () => {
    open(undefined, "/app/chat");
    expect(await screen.findByText("Private project data")).toBeVisible();
    expect(screen.queryByText("Team chat is not available yet.")).not.toBeInTheDocument();
  });
});

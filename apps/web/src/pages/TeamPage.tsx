import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { Copy, Check, LogOut, Plus, X } from "lucide-react";
import { teamApi, type WorkspaceDetail } from "../api/teamClient";
import { useAuth } from "../context/AuthContext";
import { StudioSelect } from "../components/StudioSelect";
import { GitHubConnectionPanel } from "../components/GitHubConnectionPanel";
import { AgentProvidersPanel } from "../components/AgentProvidersPanel";
import { TeamChat } from "../components/TeamChat";
import type { components } from "@daftar/contracts";
import { StudioDialog } from "../components/StudioDialog";
import { SubsectionArt } from "../components/SubsectionArt";

export function CreateWorkspacePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function create(event: React.FormEvent) {
    event.preventDefault();
    if (busy || !name.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const workspace = await teamApi.createWorkspace(name.trim());
      try {
        localStorage.setItem("daftar_workspace", workspace.id);
      } catch {
        /* Preference only. */
      }
      await auth?.refresh();
      navigate("/app", { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t create workspace.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="team-entry">
      <div className="team-entry-paper">
        <span className="studio-wordmark">daftar.</span>
        <h1>Create workspace</h1>
        <form className="team-form" onSubmit={create}>
          <label htmlFor="workspace-name">Workspace name</label>
          <input
            id="workspace-name"
            autoComplete="organization"
            required
            maxLength={120}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          {error && <p role="alert">{error}</p>}
          <button
            disabled={busy || !name.trim()}
            className="studio-button studio-button-primary"
          >
            {busy ? "Creating…" : "Create workspace"}
            <Plus size={18} />
          </button>
        </form>
        <button
          className="subsection-link"
          type="button"
          onClick={() => {
            void auth?.logout().catch((cause) => setError(String(cause)));
          }}
        >
          Sign out
        </button>
      </div>
      <SubsectionArt kind="folio" />
    </section>
  );
}

export function JoinWorkspacePage() {
  const auth = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const token = location.hash.slice(1);
  const [preview, setPreview] = useState<components["schemas"]["InvitationPreview"] | null>(null);
  const [checking, setChecking] = useState(true);
  const [retry, setRetry] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    setPreview(null); setError(null); setChecking(true);
    if (!/^[A-Za-z0-9_-]{32,100}$/.test(token)) {
      setError("This invitation link is incomplete. Ask your teammate for a new link.");
      setChecking(false);
      return;
    }
    void teamApi.previewInvitation(token).then(value => { if (active) setPreview(value); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : "Couldn’t check invitation."); })
      .finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, [token, auth?.session?.user?.id, retry]);
  async function join() {
    if (busy || !preview) return;
    setBusy(true);
    setError(null);
    try {
      const workspace = await teamApi.accept(token);
      try {
        localStorage.setItem("daftar_workspace", workspace.id);
      } catch {
        /* Preference only. */
      }
      window.history.replaceState({}, "", "/join");
      await auth?.refresh();
      navigate("/app/team", { replace: true });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t join workspace.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="team-entry">
      <section className="team-entry-paper">
        <span className="studio-wordmark">daftar.</span>
        <h1>{preview ? preview.workspace_name : "Join workspace"}</h1>
        {checking && <p role="status">Checking invitation…</p>}
        {preview && <p>{preview.already_member ? "You’re already a member." : "Join as a member"}</p>}
        <p>{auth?.session?.user?.email}</p>
        {error && <p role="alert">{error}</p>}
        <button
          className="studio-button studio-button-primary"
          type="button"
          disabled={busy || checking || !preview}
          onClick={() => void join()}
        >
          {busy ? "Joining…" : preview?.already_member ? "Open workspace" : "Accept invitation"}
        </button>
        {error && !checking && <button type="button" className="subsection-link" onClick={() => setRetry(value => value + 1)}>Check invitation again</button>}
        <Link className="subsection-link" to="/app">
          Back to workspace
        </Link>
      </section>
      <SubsectionArt kind="directory" />
    </main>
  );
}

export function TeamPage() {
  const auth = useAuth();
  const workspace = auth?.workspace;
  const [loadedDetail, setDetail] = useState<WorkspaceDetail | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const reads = useRef(0);
  const [reload, setReload] = useState(0);
  const { hash } = useLocation();
  const navigate = useNavigate();
  const tab = hash === "#connections" ? "connections" : hash === "#chat" ? "chat" : "people";
  function setTab(next: "chat" | "connections" | "people") {
    navigate({ hash: next === "people" ? "" : "#" + next }, { replace: true });
  }
  const [confirmation, setConfirmation] = useState<{ kind: "remove" | "revoke" | "leave"; id: string; name: string } | null>(null);
  const workspaceId = workspace?.id;
  const detail = loadedDetail?.workspace.id === workspaceId ? loadedDetail : null;
  useEffect(() => {
    const version = ++request.current;
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    setLoadError(null);
    setDetail(null); setInviteLink(""); setError(null); setBusy(false); setConfirmation(null);
    async function load() {
      if (!workspaceId || polling) return;
      polling = true;
      const read = ++reads.current;
      try {
        const next = await teamApi.workspace(workspaceId);
        if (version === request.current && read === reads.current) { setDetail(next); setLoadError(null); }
      } catch (cause) {
        if (version === request.current && read === reads.current) setLoadError(cause instanceof Error ? cause.message : "Couldn’t load team.");
      }
      polling = false;
      if (version === request.current) timer = setTimeout(() => void load(), 5000);
    }
    const focus = () => { clearTimeout(timer); void load(); };
    void load();
    window.addEventListener("focus", focus);
    return () => { request.current++; clearTimeout(timer); window.removeEventListener("focus", focus); };
  }, [workspaceId, reload]);

  async function perform<T>(action: () => Promise<T>, completed?: (value: T) => void) {
    if (busy || !workspaceId) return;
    const version = request.current;
    setBusy(true); setError(null);
    try {
      const result = await action();
      if (version !== request.current) return;
      completed?.(result);
      const read = ++reads.current;
      const next = await teamApi.workspace(workspaceId);
      if (version === request.current && read === reads.current) setDetail(next);
    } catch (cause) {
      if (version === request.current) setError(cause instanceof Error ? cause.message : "The action failed.");
    } finally { if (version === request.current) setBusy(false); }
  }
  async function confirmAction() {
    if (!confirmation || !workspaceId) return;
    const version = request.current;
    if (confirmation.kind === "leave") {
      if (busy) return;
      setBusy(true); setError(null);
      try {
        await teamApi.remove(workspaceId, confirmation.id);
        if (version === request.current) { setConfirmation(null); await auth?.refresh(); }
      } catch (cause) { if (version === request.current) setError(cause instanceof Error ? cause.message : "Couldn’t leave workspace."); }
      finally { if (version === request.current) setBusy(false); }
      return;
    }
    await perform(() => confirmation.kind === "revoke" ? teamApi.revoke(workspaceId, confirmation.id) : teamApi.remove(workspaceId, confirmation.id), () => { if (confirmation.kind === "revoke") setInviteLink(""); setConfirmation(null); });
  }
  async function invite(event: React.FormEvent) {
    event.preventDefault();
    if (!workspaceId) return;
    await perform(() => teamApi.invite(workspaceId, email.trim().toLowerCase()), invitation => {
      setInviteLink(`${window.location.origin}/join#${invitation.token}`);
      setCopied(false); setEmail("");
    });
  }
  if (!auth?.enabled)
    return (
      <section className="team-page">
        <h1>Team</h1>
        <p>Team accounts require the hosted app.</p>
      </section>
    );
  return (
    <section className="team-page">
      <header className="team-masthead">
        <h1>{workspace?.name || "Team"}</h1>
        <StudioSelect
          aria-label="Switch workspace"
          value={workspaceId || ""}
          onValueChange={(id) => auth.selectWorkspace(id)}
        >
          {auth.session?.workspaces?.map((w) => (
            <option key={w.id} value={w.id}>
              {w.name}
            </option>
          ))}
        </StudioSelect>
        <button
          className="studio-button"
          type="button"
          disabled={busy}
          onClick={() => {
            void auth
              .logout()
              .catch((cause) =>
                setError(
                  cause instanceof Error ? cause.message : "Couldn’t sign out.",
                ),
              );
          }}
        >
          <LogOut size={17} />
          Sign out
        </button>
      </header>
      <nav className="team-tabs" aria-label="Team settings">
        <button type="button" aria-pressed={tab === "chat"} onClick={() => setTab("chat")}>Chat</button>
        <button type="button" aria-pressed={tab === "people"} onClick={() => setTab("people")}>People</button>
        <button type="button" aria-pressed={tab === "connections"} onClick={() => setTab("connections")}>Connections</button>
      </nav>
      <div className="team-document team-directory">
        <div>
          {tab === "chat" && workspaceId && auth?.session?.user && <TeamChat key={workspaceId} workspaceId={workspaceId} userId={auth.session.user.id} />}
          {tab === "connections" && <><GitHubConnectionPanel /><AgentProvidersPanel /></>}
          {tab === "people" && <>
          {(error || loadError) && !confirmation && <p role="alert">{error || loadError} <button type="button" className="subsection-link" onClick={() => setReload(value => value + 1)}>Refresh team</button></p>}
          {!detail && !error && !loadError && <p role="status">Loading team…</p>}
          {detail && (
            <ul className="team-member-list" aria-label="Workspace members">
              {detail.members.map((member) => (
                <li key={member.id}>
                  <span>{member.email}</span>
                  <span className="team-role">{member.role}</span>
                  {workspace?.role === "owner" && member.role !== "owner" && (
                    <button
                      className="icon-button"
                      aria-label={`Remove ${member.email}`}
                      disabled={busy}
                      onClick={() => setConfirmation({ kind: "remove", id: member.id, name: member.email })}
                    >
                      <X size={17} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
          {workspace?.role === "owner" && (
            <form onSubmit={invite} className="team-form team-invite-form">
              <label htmlFor="invite-email">Invite by email</label>
              <div className="team-invite-row">
                <input
                  id="invite-email"
                  type="email"
                  required
                  maxLength={320}
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
                <button
                  className="studio-button studio-button-primary"
                  disabled={busy}
                  type="submit"
                >
                  Create invite
                  <Plus size={17} />
                </button>
              </div>
            </form>
          )}
          {inviteLink && (
            <div className="team-invite-copy">
              <label htmlFor="invite-link">Invitation link</label>
              <input id="invite-link" readOnly value={inviteLink} />
              <button
                className="studio-button"
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    .writeText(inviteLink)
                    .then(() => setCopied(true))
                    .catch(() =>
                      setError(
                        "Couldn’t copy. Select the invitation link to copy it.",
                      ),
                    );
                }}
              >
                {copied ? <Check size={17} /> : <Copy size={17} />}
                {copied ? "Copied" : "Copy link"}
              </button>
            </div>
          )}
          {detail &&
            detail.invitations.some(
              (i) =>
                !i.revoked_at &&
                !i.accepted_at &&
                new Date(i.expires_at).getTime() > Date.now(),
            ) && (
              <ul className="team-member-list" aria-label="Pending invitations">
                {detail.invitations
                  .filter(
                    (i) =>
                      !i.revoked_at &&
                      !i.accepted_at &&
                      new Date(i.expires_at).getTime() > Date.now(),
                  )
                  .map((i) => (
                    <li key={i.id}>
                      <span>{i.email}</span>
                      <span className="team-role">Invited</span>
                      <button
                        className="icon-button"
                        disabled={busy}
                        aria-label={`Revoke invitation for ${i.email}`}
                        onClick={() => setConfirmation({ kind: "revoke", id: i.id, name: i.email })}
                      >
                        <X size={17} />
                      </button>
                    </li>
                  ))}
              </ul>
            )}
          {workspace?.role === "member" && auth.session?.user && <button type="button" disabled={busy} className="subsection-link" onClick={() => setConfirmation({ kind: "leave", id: auth.session!.user!.id, name: workspace.name })}>Leave workspace</button>}
          <button
            className="subsection-link"
            type="button"
            disabled={busy}
            onClick={() => {
              void auth
                .logout(true)
                .catch((cause) =>
                  setError(
                    cause instanceof Error
                      ? cause.message
                      : "Couldn’t sign out.",
                  ),
                );
            }}
          >
            Sign out all sessions
          </button>
          </>}
        </div>
      </div>
      {confirmation && <StudioDialog label={confirmation.kind === "leave" ? "Leave workspace" : confirmation.kind === "remove" ? "Remove teammate" : "Revoke invitation"} busy={busy} onClose={() => setConfirmation(null)}>
        <div><h3>{confirmation.kind === "leave" ? `Leave ${confirmation.name}?` : confirmation.kind === "remove" ? `Remove ${confirmation.name}?` : `Revoke invite for ${confirmation.name}?`}</h3>
          <p>{confirmation.kind === "revoke" ? "The invitation link will stop working." : "Workspace access will end and assigned tasks will be released."}</p>
          {error && <p role="alert">{error}</p>}
          <div className="team-confirm-actions"><button type="button" className="studio-button" disabled={busy} onClick={() => setConfirmation(null)}>Cancel</button>
            <button type="button" className="studio-button studio-button-primary" disabled={busy} onClick={() => void confirmAction()}>{busy ? "Saving…" : "Confirm"}</button></div>
        </div>
      </StudioDialog>}
    </section>
  );
}

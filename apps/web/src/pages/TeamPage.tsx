import React, { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Copy, Check, LogOut, Plus, X } from "lucide-react";
import { teamApi, type WorkspaceDetail } from "../api/teamClient";
import { useAuth } from "../context/AuthContext";
import { StudioSelect } from "../components/StudioSelect";
import { GitHubConnectionPanel } from "../components/GitHubConnectionPanel";
import { AgentProvidersPanel } from "../components/AgentProvidersPanel";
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
  const [token] = useState(() => window.location.hash.slice(1));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function join() {
    if (busy) return;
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
        <h1>Join workspace</h1>
        <p>{auth?.session?.user?.email}</p>
        {error && <p role="alert">{error}</p>}
        <button
          className="studio-button studio-button-primary"
          type="button"
          disabled={busy || token.length < 32}
          onClick={() => void join()}
        >
          {busy ? "Joining…" : "Accept invitation"}
        </button>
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
  const [detail, setDetail] = useState<WorkspaceDetail | null>(null);
  const [email, setEmail] = useState("");
  const [inviteLink, setInviteLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const request = useRef(0);
  const workspaceId = workspace?.id;
  useEffect(() => {
    const version = ++request.current;
    setDetail(null);
    setInviteLink("");
    setError(null);
    if (workspaceId)
      void teamApi
        .workspace(workspaceId)
        .then((next) => {
          if (version === request.current) setDetail(next);
        })
        .catch((cause) => {
          if (version === request.current)
            setError(
              cause instanceof Error ? cause.message : "Couldn’t load team.",
            );
        });
    return () => {
      request.current++;
    };
  }, [workspaceId]);

  async function perform(action: () => Promise<unknown>) {
    if (busy || !workspaceId) return;
    setBusy(true);
    setError(null);
    try {
      await action();
      setDetail(await teamApi.workspace(workspaceId));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "The action failed.");
    } finally {
      setBusy(false);
    }
  }
  async function invite(event: React.FormEvent) {
    event.preventDefault();
    if (!workspaceId) return;
    await perform(async () => {
      const invitation = await teamApi.invite(
        workspaceId,
        email.trim().toLowerCase(),
      );
      setInviteLink(`${window.location.origin}/join#${invitation.token}`);
      setCopied(false);
      setEmail("");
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
      <div className="team-document">
        <div>
          <p className="team-account">{auth.session?.user?.email}</p>
          <GitHubConnectionPanel />
          <AgentProvidersPanel />
          {error && <p role="alert">{error}</p>}
          {!detail && !error && <p role="status">Loading team…</p>}
          {detail && (
            <ul className="team-member-list">
              {detail.members.map((member) => (
                <li key={member.id}>
                  <span>{member.email}</span>
                  <span className="team-role">{member.role}</span>
                  {workspace?.role === "owner" && member.role !== "owner" && (
                    <button
                      className="icon-button"
                      aria-label={`Remove ${member.email}`}
                      disabled={busy}
                      onClick={() =>
                        void perform(() =>
                          teamApi.remove(workspace.id, member.id),
                        )
                      }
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
              <ul className="team-member-list">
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
                        onClick={() =>
                          void perform(() => teamApi.revoke(workspaceId!, i.id))
                        }
                      >
                        <X size={17} />
                      </button>
                    </li>
                  ))}
              </ul>
            )}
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
        </div>
        <SubsectionArt kind="directory" />
      </div>
    </section>
  );
}

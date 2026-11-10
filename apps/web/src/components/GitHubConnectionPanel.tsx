import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { Github, ArrowUpRight, RefreshCw, Unplug } from "lucide-react";
import { githubApi, type GitHubStatus } from "../api/githubClient";
import { useAuth } from "../context/AuthContext";

export function GitHubConnectionPanel({
  projectId,
  onConnected,
  onStatus,
}: {
  projectId?: string;
  onConnected?: () => void;
  onStatus?: (status: GitHubStatus | null) => void;
}) {
  const auth = useAuth();
  const workspace = auth?.workspace;
  const location = useLocation();
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    onStatus?.(status);
  }, [status, onStatus]);
  useEffect(() => {
    let active = true;
    setStatus(null);
    setError(
      new URLSearchParams(location.search).get("github") === "failed"
        ? "GitHub connection failed. Try connecting again."
        : null,
    );
    if (workspace)
      void githubApi
        .status(workspace.id)
        .then((next) => {
          if (active) setStatus(next);
        })
        .catch((cause) => {
          if (active) setError(cause.message);
        });
    return () => {
      active = false;
    };
  }, [workspace?.id, reload, location.search]);
  if (!workspace) return null;
  async function connect() {
    if (!workspace || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await githubApi.connect(workspace.id, projectId);
      const target = new URL(result.authorization_url);
      if (
        target.origin !== "https://github.com" ||
        target.pathname !== "/login/oauth/authorize"
      )
        throw new Error("Couldn’t start GitHub connection.");
      window.location.assign(target.href);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t connect GitHub.",
      );
      setBusy(false);
    }
  }
  async function disconnect() {
    if (!workspace || busy) return;
    setBusy(true);
    setError(null);
    try {
      await githubApi.disconnect(workspace.id);
      setConfirmDisconnect(false);
      setReload((value) => value + 1);
      onConnected?.();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t disconnect GitHub.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="github-connection" aria-label="GitHub connection">
      <div className="repo-toolbar">
        <Github size={22} />
        <h2>GitHub</h2>
        {status?.connected && (
          <span className="repo-account">@{status.login}</span>
        )}
      </div>
      {error && <p role="alert">{error}</p>}
      {!status && !error && <p role="status">Loading GitHub…</p>}
      {!status && error && (
        <button
          className="studio-button"
          onClick={() => setReload((value) => value + 1)}
        >
          Retry
        </button>
      )}
      {status && !status.configured && (
        <p>Repository access needs administrator setup.</p>
      )}
      {status?.configured && (
        <div className="repo-actions">
          {workspace.role === "owner" ? (
            <>
              <button
                className="studio-button"
                disabled={busy}
                onClick={() => void connect()}
              >
                <Github size={16} />
                {status.connected ? "Reconnect" : "Connect GitHub"}
              </button>
              {status.install_url && (
                <a
                  className="subsection-link"
                  href={status.install_url}
                  target="_blank"
                  rel="noreferrer"
                >
                  Select repositories <ArrowUpRight size={16} />
                </a>
              )}
              {status.connected && (
                <button
                  className="subsection-link"
                  disabled={busy}
                  onClick={() => setConfirmDisconnect(true)}
                >
                  <Unplug size={16} />
                  Disconnect
                </button>
              )}
            </>
          ) : (
            !status.connected && <p>A workspace owner can connect GitHub.</p>
          )}
          {status.connected && onConnected && (
            <button
              className="subsection-link"
              disabled={busy}
              onClick={onConnected}
            >
              <RefreshCw size={16} />
              Refresh
            </button>
          )}
        </div>
      )}
      {confirmDisconnect && (
        <div
          className="repo-disconnect"
          role="group"
          aria-label="Disconnect GitHub"
        >
          <p>
            Disconnect GitHub and unlink this workspace’s project repositories?
          </p>
          <button
            className="studio-button"
            disabled={busy}
            onClick={() => void disconnect()}
          >
            Disconnect GitHub
          </button>
          <button
            className="subsection-link"
            disabled={busy}
            onClick={() => setConfirmDisconnect(false)}
          >
            Cancel
          </button>
        </div>
      )}
    </section>
  );
}

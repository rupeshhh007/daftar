import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  File,
  Folder,
  GitBranch,
  Link2,
  RefreshCw,
  Search,
  Unlink,
} from "lucide-react";
import {
  githubApi,
  type Branch,
  type Content,
  type Installation,
  type Repo,
  type RepoLink,
  type GitHubStatus,
} from "../api/githubClient";
import { useAuth } from "../context/AuthContext";
import { GitHubConnectionPanel } from "./GitHubConnectionPanel";
import { StudioSelect } from "./StudioSelect";
import { StudioDialog } from "./StudioDialog";
import { SubsectionArt } from "./SubsectionArt";

export function RepositoryBrowser({ projectId }: { projectId: string }) {
  const auth = useAuth();
  const workspace = auth?.workspace;
  const owner = workspace?.role === "owner";
  const [link, setLink] = useState<RepoLink | null>(null);
  const [connection, setConnection] = useState<GitHubStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [installations, setInstallations] = useState<Installation[]>([]);
  const [installPage, setInstallPage] = useState<number | null>(1);
  const [installation, setInstallation] = useState("");
  const [repos, setRepos] = useState<Repo[]>([]);
  const [chosenRepo, setChosenRepo] = useState<Repo | null>(null);
  const [repoPage, setRepoPage] = useState<number | null>(null);
  const [filter, setFilter] = useState("");
  const [branches, setBranches] = useState<Branch[]>([]);
  const [branchPage, setBranchPage] = useState<number | null>(null);
  const [branch, setBranch] = useState("");
  const [path, setPath] = useState("");
  const [snapshot, setSnapshot] = useState("");
  const [content, setContent] = useState<Content | null>(null);
  const [refresh, setRefresh] = useState(0);
  const [showUnlink, setShowUnlink] = useState(false);
  const version = useRef(0);
  const browseVersion = useRef(0);
  const repoVersion = useRef(0);
  const load = useCallback(async () => {
    const current = ++version.current;
    setLoading(true);
    setError(null);
    setContent(null);
    setLink(null);
    setBranch("");
    setPath("");
    setSnapshot("");
    snapshotRef.current = "";
    setBranches([]);
    setInstallations([]);
    setInstallPage(1);
    setInstallation("");
    setRepos([]);
    try {
      const result = await githubApi.repository(projectId);
      if (current !== version.current) return;
      setLink(result.repository || null);
      if (result.repository) {
        const data = await githubApi.branches(projectId);
        if (current !== version.current) return;
        setBranches(data.items);
        setBranchPage(data.next_page || null);
        setBranch(data.items.length ? result.repository.default_branch : "");
      }
    } catch (cause) {
      if (current === version.current)
        setError(
          cause instanceof Error ? cause.message : "Couldn’t load repository.",
        );
    } finally {
      if (current === version.current) setLoading(false);
    }
  }, [projectId]);
  useEffect(() => {
    void load();
    return () => {
      version.current++;
      browseVersion.current++;
      repoVersion.current++;
    };
  }, [load]);
  useEffect(() => {
    if (!link || !branch) return;
    const current = ++browseVersion.current;
    setContent(null);
    setError(null);
    void githubApi
      .content(projectId, branch, path, snapshot || undefined)
      .then((data) => {
        if (current !== browseVersion.current) return;
        setContent(data);
        // Store the revision for subsequent navigation without triggering another request.
        snapshotRef.current = data.commit_sha;
      })
      .catch((cause) => {
        if (current === browseVersion.current) setError(cause.message);
      });
    return () => {
      browseVersion.current++;
    };
  }, [projectId, link, branch, path, snapshot, refresh]);
  const snapshotRef = useRef("");
  async function loadInstallations(page: number) {
    if (!workspace || busy) return;
    setBusy(true);
    setError(null);
    try {
      const data = await githubApi.installations(workspace.id, page);
      setInstallations((items) =>
        page === 1 ? data.items : [...items, ...data.items],
      );
      setInstallPage(data.next_page || null);
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : "Couldn’t load GitHub accounts.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function loadRepos(id: string, page = 1) {
    if (!workspace) return;
    const current = ++repoVersion.current;
    setBusy(true);
    setError(null);
    if (page === 1) setRepos([]);
    try {
      const data = await githubApi.repositories(workspace.id, Number(id), page);
      if (current === repoVersion.current) {
        setRepos((items) =>
          page === 1 ? data.items : [...items, ...data.items],
        );
        setRepoPage(data.next_page || null);
      }
    } catch (cause) {
      if (current === repoVersion.current)
        setError(
          cause instanceof Error
            ? cause.message
            : "Couldn’t load repositories.",
        );
    } finally {
      if (current === repoVersion.current) setBusy(false);
    }
  }
  async function bind(repo: Repo) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await githubApi.bind(projectId, Number(installation), repo);
      setChosenRepo(null);
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Couldn’t link repository.",
      );
    } finally {
      setBusy(false);
    }
  }
  function navigate(next: string) {
    setPath(next);
    setSnapshot(snapshotRef.current);
  }
  if (!workspace) return null;
  return (
    <div className="repository-browser subsection-enter">
      {(!link || error) && (
        <GitHubConnectionPanel
          projectId={projectId}
          onStatus={setConnection}
          onConnected={() => void load()}
        />
      )}
      {loading && <p role="status">Loading repository…</p>}
      {error && !chosenRepo && (
        <div className="repo-error" role="alert">
          <p>{error}</p>
          <button className="studio-button" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {!loading && !link && (
        <div className="repo-onboarding">
          <div>
            {owner && connection?.connected ? (
              <>
                {installations.length === 0 && (
                  <button
                    className="studio-button"
                    disabled={busy}
                    onClick={() => void loadInstallations(1)}
                  >
                    <Link2 size={17} />
                    Choose repository
                  </button>
                )}
                {installations.length > 0 && (
                  <>
                    <StudioSelect
                      aria-label="GitHub account"
                      value={installation}
                      disabled={busy}
                      onValueChange={(id) => {
                        setInstallation(id);
                        void loadRepos(id);
                      }}
                    >
                      <option value="" disabled>
                        Choose account
                      </option>
                      {installations.map((item) => (
                        <option key={item.id} value={String(item.id)}>
                          {item.account}
                        </option>
                      ))}
                    </StudioSelect>
                    {installPage && (
                      <button
                        className="subsection-link"
                        disabled={busy}
                        onClick={() => void loadInstallations(installPage)}
                      >
                        More accounts
                      </button>
                    )}
                  </>
                )}
                {installation && (
                  <>
                    <label className="repo-search">
                      <Search size={17} />
                      <input
                        aria-label="Search repositories"
                        value={filter}
                        onChange={(event) => setFilter(event.target.value)}
                        placeholder="Search repositories"
                      />
                    </label>
                    <ul className="repo-picker">
                      {repos
                        .filter((repo) =>
                          repo.full_name
                            .toLowerCase()
                            .includes(filter.toLowerCase()),
                        )
                        .map((repo) => (
                          <li key={repo.id}>
                            <button
                              disabled={busy}
                              onClick={() => setChosenRepo(repo)}
                            >
                              <Folder size={20} />
                              <span>{repo.full_name}</span>
                              <Link2 size={17} />
                            </button>
                          </li>
                        ))}
                    </ul>
                    {repoPage && (
                      <button
                        className="subsection-link"
                        disabled={busy}
                        onClick={() => void loadRepos(installation, repoPage)}
                      >
                        More repositories
                      </button>
                    )}
                    {!busy && repos.length === 0 && (
                      <p>
                        No selected repositories. Select one in the GitHub
                        installation, then refresh.
                      </p>
                    )}
                  </>
                )}
                {busy && <p role="status">Loading GitHub…</p>}
                {!busy &&
                  installations.length === 0 &&
                  installPage === null && (
                    <p>
                      No installation found. Select repositories in GitHub, then
                      try again.
                    </p>
                  )}
              </>
            ) : !owner ? (
              <p>A workspace owner can choose the project repository.</p>
            ) : null}
          </div>
          <SubsectionArt kind="folio" />
        </div>
      )}
      {chosenRepo && (
        <StudioDialog
          label="Share repository"
          busy={busy}
          onClose={() => setChosenRepo(null)}
        >
          <h2>{chosenRepo.full_name}</h2>
          <p>
            {chosenRepo.private ? "Private repository." : "Public repository."}{" "}
            Everyone in this workspace will be able to read its files.
          </p>
          {error && <p role="alert">{error}</p>}
          <div className="repo-actions">
            <button
              className="subsection-link"
              disabled={busy}
              onClick={() => setChosenRepo(null)}
            >
              Cancel
            </button>
            <button
              className="studio-button studio-button-primary"
              disabled={busy}
              onClick={() => void bind(chosenRepo)}
            >
              Share with workspace
            </button>
          </div>
        </StudioDialog>
      )}
      {link && (
        <>
          <header className="repo-toolbar">
            <Folder size={24} />
            <h2>{link.full_name}</h2>
            <a
              className="subsection-link"
              href={`https://github.com/${link.full_name}`}
              target="_blank"
              rel="noreferrer"
              aria-label="Open repository in GitHub"
            >
              <ArrowUpRight size={18} />
            </a>
            <GitBranch size={16} />
            <StudioSelect
              aria-label="Branch"
              value={branch}
              onValueChange={(value) => {
                setBranch(value);
                setPath("");
                setSnapshot("");
                snapshotRef.current = "";
              }}
            >
              {!branches.some((item) => item.name === link.default_branch) && (
                <option value={link.default_branch}>
                  {link.default_branch}
                </option>
              )}
              {branches.map((item) => (
                <option key={item.name} value={item.name}>
                  {item.name}
                </option>
              ))}
            </StudioSelect>
            {branchPage && (
              <button
                className="subsection-link"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void githubApi
                    .branches(projectId, branchPage)
                    .then((data) => {
                      setBranches((items) => [...items, ...data.items]);
                      setBranchPage(data.next_page || null);
                    })
                    .catch((cause) => setError(cause.message))
                    .finally(() => setBusy(false));
                }}
              >
                More branches
              </button>
            )}
            <button
              className="icon-button"
              aria-label="Refresh repository"
              onClick={() => {
                setSnapshot("");
                snapshotRef.current = "";
                setRefresh((value) => value + 1);
              }}
            >
              <RefreshCw size={17} />
            </button>
            {owner && (
              <button
                className="icon-button"
                aria-label="Unlink repository"
                onClick={() => setShowUnlink(true)}
              >
                <Unlink size={17} />
              </button>
            )}
          </header>
          {showUnlink && (
            <div className="repo-disconnect">
              <p>Unlink {link.full_name}?</p>
              <button
                className="studio-button"
                disabled={busy}
                onClick={() => {
                  setBusy(true);
                  void githubApi
                    .unbind(projectId)
                    .then(() => {
                      setShowUnlink(false);
                      return load();
                    })
                    .catch((cause) => setError(cause.message))
                    .finally(() => setBusy(false));
                }}
              >
                Unlink
              </button>
              <button
                className="subsection-link"
                onClick={() => setShowUnlink(false)}
              >
                Cancel
              </button>
            </div>
          )}
          <nav className="repo-breadcrumbs" aria-label="Repository path">
            <button onClick={() => navigate("")}>Files</button>
            {path
              .split("/")
              .filter(Boolean)
              .map((part, index, parts) => (
                <button
                  key={index}
                  onClick={() => navigate(parts.slice(0, index + 1).join("/"))}
                >
                  {part}
                </button>
              ))}
          </nav>
          {!content && !error && branch && <p role="status">Loading files…</p>}
          {!loading && !branch && !error && <p>No commits yet.</p>}
          {content && (
            <>
              <div className="repo-revision">
                <code title={content.commit_sha}>
                  {content.commit_sha.slice(0, 7)}
                </code>
                {path && (
                  <button
                    className="subsection-link"
                    onClick={() =>
                      navigate(path.split("/").slice(0, -1).join("/"))
                    }
                  >
                    <ArrowLeft size={16} />
                    Back
                  </button>
                )}
              </div>
              {content.type === "dir" ? (
                <>
                  <ul className="repo-files">
                    {(content.entries || []).map((entry) => (
                      <li key={entry.path}>
                        <button onClick={() => navigate(entry.path)}>
                          {entry.type === "dir" ? (
                            <Folder size={20} />
                          ) : (
                            <File size={19} />
                          )}
                          <span>{entry.name}</span>
                          <span className="repo-size">
                            {entry.type !== "dir" &&
                              `${Math.ceil(entry.size / 1024)} KB`}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  {(content.entries || []).length === 0 && (
                    <p>This directory is empty.</p>
                  )}
                  {content.directory_limit_reached && (
                    <p>
                      GitHub limits this view to 1,000 entries. Open the
                      repository to see the full directory.
                    </p>
                  )}
                </>
              ) : content.text !== null && content.text !== undefined ? (
                <pre className="repo-code" tabIndex={0} aria-label={path}>
                  <code>{content.text}</code>
                </pre>
              ) : (
                <p>{content.unavailable || "No preview available."}</p>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

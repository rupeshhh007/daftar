import { useEffect, useId, useRef, useState } from "react";
import { ArrowUpRight, GitPullRequest } from "lucide-react";
import { publicationApi, type PublicationStatus } from "../api/publicationClient";
import { StudioDialog } from "./StudioDialog";

export function PublicationPanel({ buildId, owner }: { buildId: string; owner: boolean }) {
  const [status, setStatus] = useState<PublicationStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [review, setReview] = useState(false);
  const [approved, setApproved] = useState(false);
  const [busy, setBusy] = useState(false);
  const scope = useRef(0);
  const availabilityId = useId();
  useEffect(() => { setStatus(null); setReview(false); setApproved(false); }, [buildId]);
  useEffect(() => {
    const version = ++scope.current;
    let timer: ReturnType<typeof setTimeout>;
    let mounted = true;
    async function load() {
      try {
        const value = await publicationApi.status(buildId);
        if (!mounted || scope.current !== version) return;
        setStatus(value); setError(null);
        if (value.latest?.state === "QUEUED" || value.latest?.state === "RUNNING") timer = setTimeout(() => void load(), 2500);
      } catch (cause) { if (mounted && scope.current === version) setError(cause instanceof Error ? cause.message : "Couldn’t load publication."); }
    }
    void load();
    return () => { mounted = false; scope.current++; clearTimeout(timer); };
  }, [buildId, reload]);
  const current = status?.latest;
  const preview = status?.preview;
  const running = current?.state === "QUEUED" || current?.state === "RUNNING";
  const availability = !status
    ? error ? "Refresh to check whether the draft is available." : "Checking GitHub publication availability…"
    : status.reason || (!preview ? "A draft preview will be available when the patch and checks are ready."
      : "Review the exact patch and draft before approving publication.");
  async function publish() {
    if (!approved || !preview || !status?.writable || busy) return;
    const version = scope.current;
    setBusy(true); setError(null);
    try {
      await publicationApi.approve(buildId, preview.patch_digest, preview.verification_id, current?.approval_digest || preview.approval_digest, current?.state === "NEEDS_INPUT");
      if (version === scope.current) { setReview(false); setApproved(false); setReload(value => value + 1); }
    } catch (cause) { if (version === scope.current) setError(cause instanceof Error ? cause.message : "Publication couldn’t start."); }
    finally { setBusy(false); }
  }
  async function stop() {
    if (busy) return;
    const version = scope.current;
    setBusy(true); setError(null);
    try {
      await publicationApi.stop(buildId);
      if (version === scope.current) setReload(value => value + 1);
    } catch (cause) { if (version === scope.current) setError(cause instanceof Error ? cause.message : "Couldn’t stop publication."); }
    finally { setBusy(false); }
  }
  return <section className="publication-panel" aria-label="GitHub publication">
    <header><GitPullRequest size={24} /><h3>GitHub</h3>{current?.pr_url && <a className="studio-button" href={current.pr_url} target="_blank" rel="noreferrer">Open PR <ArrowUpRight size={16} /></a>}</header>
    {owner && running && <button className="studio-button" disabled={busy} onClick={() => void stop()}>Stop publication</button>}
    {current && <p role="status">{current.phase}</p>}
    {error && <p role="alert">{error}</p>}
    {!running && !current?.pr_url && <p id={availabilityId} role="status">{availability}</p>}
    {owner && !running && !current?.pr_url && <button className="studio-button studio-button-primary" aria-describedby={availabilityId} disabled={!preview} onClick={() => { setApproved(false); setReview(true); }}>Review publication</button>}
    <button className="studio-button" disabled={busy} onClick={() => setReload(value => value + 1)}>Refresh</button>
    {review && preview && <StudioDialog label="Review GitHub publication" busy={busy} onClose={() => setReview(false)}><form className="publication-review" onSubmit={event => { event.preventDefault(); void publish(); }}>
      <h2>Draft pull request</h2><dl><dt>Repository</dt><dd>{preview.repository}</dd><dt>Branch</dt><dd>{preview.branch}</dd><dt>Base</dt><dd>{preview.base_branch} · {preview.base_commit.slice(0, 12)}</dd></dl>
      <h3>{current?.title || preview.title}</h3><pre>{current?.body || preview.body}</pre>
      <p>Creating this branch and PR may trigger your repository’s existing CI and preview deployments.</p>
      <label className="verification-consent"><input type="checkbox" checked={approved} onChange={event => setApproved(event.target.checked)} disabled={busy} />Approve this patch for a GitHub draft PR</label>
      {!status?.writable && <p role="status">{status?.reason}</p>}{error && <p role="alert">{error}</p>}
      <div><button type="button" className="studio-button" disabled={busy} onClick={() => setReview(false)}>Cancel</button><button className="studio-button studio-button-primary" disabled={!approved || !status?.writable || busy}>{busy ? "Queuing…" : current?.state === "NEEDS_INPUT" ? "Resume publication" : "Create draft PR"}</button></div>
    </form></StudioDialog>}
  </section>;
}

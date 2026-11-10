import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Square, X, ZoomIn, ZoomOut } from "lucide-react";
import { verificationApi, type Verification, type VerificationStatus } from "../api/verificationClient";
import { StudioDialog } from "./StudioDialog";
import { StudioSelect } from "./StudioSelect";

const pending = (value: Verification | null | undefined) => value?.state === "QUEUED" || value?.state === "RUNNING";
const labels: Record<Verification["state"], string> = { QUEUED: "Queued", RUNNING: "Running checks", PASSED: "Checks passed", FAILED: "Checks failed", CANCELLED: "Cancelled", INTERRUPTED: "Interrupted" };

export function VerificationPanel({ buildId, owner, onChange, refreshToken, embedded = false }: { buildId: string; owner: boolean; embedded?: boolean; refreshToken?: string; onChange: (value: Verification | null) => void }) {
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [attempt, setAttempt] = useState<Verification | null>(null);
  const [image, setImage] = useState<{ id: string; label: string; width: number } | null>(null);
  const [zoom, setZoom] = useState(100);
  const [selected, setSelected] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [consent, setConsent] = useState(false);
  const key = useRef(crypto.randomUUID());
  const version = useRef(0);
  useEffect(() => {
    setImage(null); setSelected(null); setAttempt(null); setStatus(null); setConfirm(false); setConsent(false); onChange(null);
  }, [buildId, onChange]);
  useEffect(() => {
    let mounted = true;
    const request = ++version.current;
    let timer: ReturnType<typeof setTimeout>;
    setError(null);
    async function load() {
      try {
        const [value, historical] = await Promise.all([verificationApi.status(buildId), selected ? verificationApi.get(selected) : Promise.resolve(null)]);
        const current = historical || value.latest;
        if (current && current.build_id !== buildId) throw new Error("This verification belongs to another patch.");
        if (!mounted || request !== version.current) return;
        setStatus(value); setAttempt(current); onChange(current);
        if (pending(value.latest)) timer = setTimeout(() => void load(), 2500);
      } catch (cause) { if (mounted && request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t load checks."); }
    }
    void load();
    return () => { mounted = false; version.current++; clearTimeout(timer); };
  }, [buildId, selected, reload, onChange, refreshToken]);
  async function launch() {
    if (!consent || busy) return;
    const request = version.current;
    setBusy(true); setError(null);
    try {
      const value = await verificationApi.launch(buildId, key.current, status?.execution_backend || "vercel");
      key.current = crypto.randomUUID();
      if (request === version.current) { setAttempt(value); onChange(value); setSelected(null); setConfirm(false); setConsent(false); setReload(value => value + 1); }
    } catch (cause) { if (request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t start checks."); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!status?.latest || busy) return;
    const request = version.current;
    setBusy(true); setError(null);
    try {
      const value = await verificationApi.cancel(status.latest.id);
      if (request === version.current) { setAttempt(value); onChange(value); setReload(value => value + 1); }
    } catch (cause) { if (request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t cancel checks."); }
    finally { setBusy(false); }
  }
  return <section className="verification-panel" aria-label="Isolated checks">
    {(!embedded || owner) && <header><h2>Checks</h2><span role="status">{attempt ? labels[attempt.state] : status ? status.configured ? status.worker_online ? "Ready" : "Worker offline" : "Worker setup required" : "Loading…"}</span>
      {owner && !pending(status?.latest) && <button className="studio-button" disabled={!status?.configured || !status.worker_online || busy} onClick={() => { setConsent(false); setConfirm(true); }}>Run checks</button>}
      {owner && pending(status?.latest) && <button className="studio-button" disabled={busy} onClick={() => void cancel()}><Square size={14} /> Cancel checks</button>}
    </header>}
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh checks</button></p>}
    {(status?.history?.length ?? 0) > 1 && <StudioSelect aria-label="Check attempt" disabled={pending(status?.latest)} value={attempt?.id || ""} onValueChange={setSelected}>{status!.history!.map(item => <option key={item.id} value={item.id}>{new Date(item.created_at).toLocaleString()} · {labels[item.state as Verification["state"]] || item.state}</option>)}</StudioSelect>}
    {attempt && <>
      <span>{attempt.execution_backend === "local_docker" ? "Local Docker" : "Vercel Sandbox"}</span>
      {pending(attempt) && <p role="status"><Loader2 className="animate-spin" size={16} /> {attempt.phase}</p>}
      {attempt.error_message && <p role="alert">{attempt.error_message}</p>}
      <ol>{attempt.checks.map((check, index) => <li key={index}><details><summary>{check.exit_code === 0 ? <Check size={16} /> : check.exit_code !== null && check.exit_code !== undefined ? <X size={16} /> : null}<span>{check.label}</span><span>{check.exit_code === null || check.exit_code === undefined ? check.command_id ? pending(attempt) ? "Running" : "Stopped" : "Not run" : `Exit ${check.exit_code}`}</span></summary><code>{check.command.join(" ")}</code>{check.log && <pre>{check.log}</pre>}</details></li>)}</ol>
      {attempt.checks.some(check => check.browser_results?.length) && <ol aria-label="Browser interactions">{attempt.checks.flatMap(check => check.browser_results || []).map(result => <li key={result.id}><details><summary>{result.status === "PASSED" ? <Check size={16} aria-label="Passed" /> : <X size={16} aria-label="Failed" />}<span>{result.name}</span><span>{result.viewport} · {result.theme}</span></summary><p>{result.detail}</p><code>{result.route} · {result.selector}</code>{result.kind === "keyboard" && <p>Tab: {result.forward_tabs} · Shift+Tab: {result.reverse_tabs}</p>}</details></li>)}</ol>}
      {!!attempt.artifacts?.length && <div className="verification-screenshots" aria-label="Rendered viewports">{attempt.artifacts.map(artifact => <figure key={artifact.id}><button type="button" aria-label={`Open ${artifact.label} rendering`} onClick={() => { setImage(artifact); setZoom(100); }}><img src={verificationApi.artifactUrl(attempt.id, artifact.id)} alt={`${artifact.label} rendering at ${artifact.width}px`} loading="lazy" /></button><figcaption>{artifact.label} · {artifact.width}px</figcaption></figure>)}</div>}
    </>}
    {image && attempt && <StudioDialog label={`${image.label} rendering`} onClose={() => setImage(null)}><div className="evidence-viewer">
      <header><h2>{image.label}</h2><span>{image.width}px · /</span><button className="icon-button" aria-label="Close rendering" onClick={() => setImage(null)}><X size={18} /></button></header>
      <div className="evidence-zoom" role="group" aria-label="Image zoom"><button className="studio-button" aria-label="Zoom out" disabled={zoom <= 50} onClick={() => setZoom(value => value - 25)}><ZoomOut size={18} /></button><button className="studio-button" aria-label="Reset zoom" onClick={() => setZoom(100)}>{zoom}%</button><button className="studio-button" aria-label="Zoom in" disabled={zoom >= 200} onClick={() => setZoom(value => value + 25)}><ZoomIn size={18} /></button></div>
      <div className="evidence-canvas" tabIndex={0} aria-label="Scrollable rendering"><img src={verificationApi.artifactUrl(attempt.id, image.id)} alt={`${image.label} isolated rendering`} style={{ width: `${image.width * zoom / 100}px` }} /></div>
      <p>External services blocked during capture.</p>
    </div></StudioDialog>}
    {confirm && <StudioDialog label="Run isolated checks" busy={busy} onClose={() => setConfirm(false)}><form className="task-review-form" onSubmit={event => { event.preventDefault(); void launch(); }}><h2>Run isolated checks</h2><p>{status?.execution_backend === "local_docker" ? "Run this pinned repository’s source files, assets and patch in an isolated Docker container on this Mac." : "Send this pinned repository’s source files, assets and patch to Vercel Sandbox."} Dependency installation contacts npm registries. Project checks run with outbound network access blocked. GitHub stays unchanged.</p><label className="verification-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} /> Allow source transfer and execution</label>{error && <p role="alert">{error}</p>}<div><button type="button" className="studio-button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button><button className="studio-button studio-button-primary" disabled={!consent || busy}>{busy ? "Starting…" : "Run checks"}</button></div></form></StudioDialog>}
  </section>;
}

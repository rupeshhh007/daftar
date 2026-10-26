import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Square, X } from "lucide-react";
import { verificationApi, type Verification, type VerificationStatus } from "../api/verificationClient";
import { StudioDialog } from "./StudioDialog";
import { StudioSelect } from "./StudioSelect";

const pending = (value: Verification | null | undefined) => value?.state === "QUEUED" || value?.state === "RUNNING";
const labels: Record<Verification["state"], string> = { QUEUED: "Queued", RUNNING: "Running checks", PASSED: "Checks passed", FAILED: "Checks failed", CANCELLED: "Cancelled", INTERRUPTED: "Interrupted" };

export function VerificationPanel({ buildId, owner, onChange }: { buildId: string; owner: boolean; onChange: (value: Verification | null) => void }) {
  const [status, setStatus] = useState<VerificationStatus | null>(null);
  const [attempt, setAttempt] = useState<Verification | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [consent, setConsent] = useState(false);
  const key = useRef(crypto.randomUUID());
  const version = useRef(0);
  useEffect(() => {
    setSelected(null); setAttempt(null); setStatus(null); setConfirm(false); setConsent(false); onChange(null);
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
  }, [buildId, selected, reload, onChange]);
  async function launch() {
    if (!consent || busy) return;
    const request = version.current;
    setBusy(true); setError(null);
    try {
      const value = await verificationApi.launch(buildId, key.current);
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
    <header><h2>Checks</h2><span role="status">{attempt ? labels[attempt.state] : status ? status.configured ? status.worker_online ? "Ready" : "Worker offline" : "Worker setup required" : "Loading…"}</span>
      {owner && !pending(status?.latest) && <button className="studio-button" disabled={!status?.configured || !status.worker_online || busy} onClick={() => { setConsent(false); setConfirm(true); }}>Run checks</button>}
      {owner && pending(status?.latest) && <button className="studio-button" disabled={busy} onClick={() => void cancel()}><Square size={14} /> Cancel checks</button>}
    </header>
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh checks</button></p>}
    {(status?.history?.length ?? 0) > 1 && <StudioSelect aria-label="Check attempt" disabled={pending(status?.latest)} value={attempt?.id || ""} onValueChange={setSelected}>{status!.history!.map(item => <option key={item.id} value={item.id}>{new Date(item.created_at).toLocaleString()} · {labels[item.state as Verification["state"]] || item.state}</option>)}</StudioSelect>}
    {attempt && <>
      {pending(attempt) && <p role="status"><Loader2 className="animate-spin" size={16} /> {attempt.phase}</p>}
      {attempt.error_message && <p role="alert">{attempt.error_message}</p>}
      <ol>{attempt.checks.map((check, index) => <li key={index}><details><summary>{check.exit_code === 0 ? <Check size={16} /> : check.exit_code !== null && check.exit_code !== undefined ? <X size={16} /> : null}<span>{check.label}</span><span>{check.exit_code === null || check.exit_code === undefined ? check.command_id && pending(attempt) ? "Running" : "Not run" : `Exit ${check.exit_code}`}</span></summary><code>{check.command.join(" ")}</code>{check.log && <pre>{check.log}</pre>}</details></li>)}</ol>
    </>}
    {confirm && <StudioDialog label="Run isolated checks" busy={busy} onClose={() => setConfirm(false)}><form className="task-review-form" onSubmit={event => { event.preventDefault(); void launch(); }}><h2>Run isolated checks</h2><p>Send this pinned repository’s source files, assets and patch to Vercel Sandbox. Dependency installation contacts npm registries. It then runs configured project checks with outbound network access blocked. GitHub stays unchanged.</p><label className="verification-consent"><input type="checkbox" checked={consent} onChange={event => setConsent(event.target.checked)} disabled={busy} /> Allow source transfer and execution</label>{error && <p role="alert">{error}</p>}<div><button type="button" className="studio-button" disabled={busy} onClick={() => setConfirm(false)}>Cancel</button><button className="studio-button studio-button-primary" disabled={!consent || busy}>{busy ? "Starting…" : "Run checks"}</button></div></form></StudioDialog>}
  </section>;
}

import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { autopilotApi, type AutopilotStatus } from "../api/autopilotClient";
import { teamBuildApi, type TeamBuild } from "../api/teamBuildClient";
import { useAuth } from "../context/AuthContext";
import { StudioDialog } from "./StudioDialog";
import { StudioSelect } from "./StudioSelect";
import { VerificationPanel } from "./VerificationPanel";

const DiffViewer = lazy(() => import("./DiffViewer").then(module => ({ default: module.DiffViewer })));
const noop = () => {};
const active = (state?: string) => state === "BUILDING" || state === "CHECKING";

export function MissionAutopilot({ planId, missionId }: { planId: string; missionId: string }) {
  const auth = useAuth();
  const owner = auth?.workspace?.role === "owner";
  const [status, setStatus] = useState<AutopilotStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [consent, setConsent] = useState(false);
  const [budget, setBudget] = useState(2);
  const [showPatch, setShowPatch] = useState(false);
  const [patch, setPatch] = useState<TeamBuild | null>(null);
  const key = useRef(crypto.randomUUID());
  const scope = useRef(0);
  const latest = status?.latest;
  const attempt = latest?.attempts[latest.attempts.length - 1];
  useEffect(() => {
    setStatus(null); setDialog(false); setConsent(false); setShowPatch(false); setPatch(null);
  }, [planId, auth?.workspace?.id]);
  useEffect(() => {
    let mounted = true;
    const request = ++scope.current;
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const value = await autopilotApi.status(planId);
        if (!mounted || request !== scope.current) return;
        setStatus(value); setError(null);
        if (active(value.latest?.state)) timer = setTimeout(() => void load(), 2500);
      } catch (cause) { if (mounted && request === scope.current) setError(cause instanceof Error ? cause.message : "Mission connection lost."); }
    }
    void load();
    return () => { mounted = false; scope.current++; clearTimeout(timer); };
  }, [planId, reload, auth?.workspace?.id]);
  useEffect(() => {
    const refresh = () => setReload(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  useEffect(() => {
    setPatch(null);
    if (!showPatch || !attempt || attempt.build_state !== "REVIEW") return;
    let mounted = true;
    void teamBuildApi.get(attempt.build_id).then(value => { if (mounted) setPatch(value); })
      .catch(cause => { if (mounted) setError(cause instanceof Error ? cause.message : "Couldn’t load changes."); });
    return () => { mounted = false; };
  }, [attempt?.build_id, attempt?.build_state, showPatch]);
  async function start() {
    if (!consent || busy) return;
    const request = scope.current;
    setBusy(true); setError(null);
    try {
      const value = await autopilotApi.start(planId, key.current, budget);
      key.current = crypto.randomUUID();
      if (request === scope.current) { setStatus(current => current ? { ...current, latest: value } : current); setDialog(false); setConsent(false); setReload(v => v + 1); }
    } catch (cause) { if (request === scope.current) setError(cause instanceof Error ? cause.message : "Couldn’t start the mission."); }
    finally { setBusy(false); }
  }
  async function stop() {
    if (!latest || busy) return;
    const request = scope.current;
    setBusy(true); setError(null);
    try {
      const value = await autopilotApi.stop(planId, latest.id);
      if (request === scope.current) { setStatus(current => current ? { ...current, latest: value } : current); setReload(v => v + 1); }
    } catch (cause) { if (request === scope.current) setError(cause instanceof Error ? cause.message : "Couldn’t stop the mission."); }
    finally { setBusy(false); }
  }
  return <section className="mission-autopilot" aria-label="Mission autopilot">
    <div className="autopilot-cover" aria-hidden="true"><img src="/assets/studio/mission-workbench.jpg" alt="" width="1536" height="1024" /></div>
    <header><h2>Autopilot</h2><span role="status">{latest?.phase || (status ? status.configured ? status.worker_online ? "Ready" : "Worker offline" : "Setup required" : "Loading…")}</span>
      {owner && (active(latest?.state) ? <button className="studio-button" disabled={busy} onClick={() => void stop()}>Stop</button> : <button className="studio-button studio-button-primary" disabled={!status?.configured || !status.worker_online || busy} onClick={() => { setConsent(false); setDialog(true); }}>{latest ? "Run again" : "Start"}</button>)}
    </header>
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh mission</button></p>}
    {!!latest?.attempts.length && <ol className="autopilot-attempts" aria-label="Mission attempts">{latest.attempts.map(item => <li key={item.build_id}><Link to={`/app/build/${item.build_id}?${new URLSearchParams({ mission: missionId, plan: planId })}`}>Attempt {item.iteration}</Link><span>{item.verification_state === "PASSED" ? "Checks passed" : item.verification_state === "FAILED" ? "Checks failed" : item.verification_state ? item.verification_state.toLowerCase() : item.build_state === "REVIEW" ? "Changes ready" : item.build_state.toLowerCase()}</span></li>)}</ol>}
    {attempt?.build_state === "REVIEW" && <>
      <VerificationPanel key={attempt.build_id} buildId={attempt.build_id} owner={false} onChange={noop} refreshToken={`${attempt.verification_id}:${attempt.verification_state}`} />
      <details open={showPatch} onToggle={event => setShowPatch(event.currentTarget.open)}><summary>Changes</summary>{showPatch && (patch ? <Suspense fallback={<p role="status">Opening changes…</p>}><div className="team-build-diff"><DiffViewer diffText={patch.patch} diffStat={null} /></div></Suspense> : <p role="status">Loading changes…</p>)}</details>
    </>}
    {dialog && <StudioDialog label="Start mission autopilot" busy={busy} onClose={() => setDialog(false)}><form className="task-review-form" onSubmit={event => { event.preventDefault(); void start(); }}>
      <h2>Start autopilot</h2><p>Send selected repository source and previous check output to OpenAI for changes, then filtered source/assets and each patch to Vercel for isolated checks. Failed checks and uncovered criteria feed the next attempt. The current patch is checked first when available. New generations use your ChatGPT allowance; each check uses a ten-minute Hobby sandbox. GitHub publishing and browser acceptance remain separate review steps.</p>
      <StudioSelect aria-label="Attempt limit" value={String(budget)} disabled={busy} onValueChange={value => { setBudget(Number(value)); key.current = crypto.randomUUID(); }}>{[1, 2, 3].map(value => <option key={value} value={value}>{value} {value === 1 ? "attempt" : "attempts"}</option>)}</StudioSelect>
      <label className="verification-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} /> Allow generation and isolated checks</label>
      {error && <p role="alert">{error}</p>}<div><button type="button" className="studio-button" disabled={busy} onClick={() => setDialog(false)}>Cancel</button><button className="studio-button studio-button-primary" disabled={!consent || busy}>{busy ? "Starting…" : "Start mission"}</button></div>
    </form></StudioDialog>}
  </section>;
}

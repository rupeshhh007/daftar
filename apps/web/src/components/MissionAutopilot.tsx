import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Code2, ShieldCheck, GitPullRequest, ArrowUpRight } from "lucide-react";
import { autopilotApi, type AutopilotStatus } from "../api/autopilotClient";
import { generationDestination } from "../api/providerIdentity";
import { teamBuildApi, type TeamBuild } from "../api/teamBuildClient";
import { useAuth } from "../context/AuthContext";
import { StudioDialog } from "./StudioDialog";
import { PublicationPanel } from "./PublicationPanel";
import { VerificationPanel } from "./VerificationPanel";

const DiffViewer = lazy(() => import("./DiffViewer").then(module => ({ default: module.DiffViewer })));
const noop = () => {};
const active = (state?: string) => state === "BUILDING" || state === "CHECKING";

export function MissionAutopilot({ planId, onOpenTasks }: { planId: string; missionId: string; onOpenTasks?: () => void }) {
  const auth = useAuth();
  const owner = auth?.workspace?.role === "owner";
  const [status, setStatus] = useState<AutopilotStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [consent, setConsent] = useState(false);
  const [budget, setBudget] = useState(2);
  const [view, setView] = useState<"changes" | "checks" | "publish">("checks");
  const [selectedBuild, setSelectedBuild] = useState<string | null>(null);
  const showPatch = view === "changes";
  const [patch, setPatch] = useState<TeamBuild | null>(null);
  const key = useRef(crypto.randomUUID());
  const scope = useRef(0);
  const latest = status?.latest;
  const attempt = latest?.attempts.find(item => item.build_id === selectedBuild) || latest?.attempts[latest.attempts.length - 1];
  useEffect(() => { setSelectedBuild(null); }, [latest?.id]);
  useEffect(() => {
    setStatus(null); setDialog(false); setConsent(false); setView("checks"); setPatch(null);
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
      } catch (cause) {
        if (mounted && request === scope.current) {
          setError(cause instanceof Error ? cause.message : "Mission connection lost.");
          if (cause instanceof TypeError) timer = setTimeout(() => void load(), 5000);
        }
      }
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
      const value = await autopilotApi.start(planId, key.current, budget, status?.provider_id || "chatgpt_plan");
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
    <header><h2>Autopilot</h2><span role="status">{latest?.phase.replace("in 1 attempts", "in 1 attempt") || (status ? status.configured ? status.worker_online ? "Ready" : "Worker offline" : "Setup required" : "Loading…")}</span>
      {owner && (active(latest?.state) ? <button className="studio-button" disabled={busy} onClick={() => void stop()}>Stop</button> : <button className="studio-button studio-button-primary" disabled={!status?.configured || !status.worker_online || busy} onClick={() => { setConsent(false); setDialog(true); }}>{latest ? "Run again" : "Start"}</button>)}
    </header>
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh mission</button></p>}
    <div className="mission-stagebar" role="group" aria-label="Work sections">
      <button aria-pressed={view === "changes"} onClick={() => setView("changes")}><Code2 size={22} /><strong>Changes</strong><span>{attempt ? attempt.build_state === "REVIEW" ? "Ready" : attempt.build_state.toLowerCase() : "Pending"}</span></button>
      <button aria-pressed={view === "checks"} onClick={() => setView("checks")}><ShieldCheck size={22} /><strong>Checks</strong><span>{attempt?.verification_state?.toLowerCase() || "Pending"}</span></button>
      <button aria-pressed={view === "publish"} onClick={() => setView("publish")}><GitPullRequest size={22} /><strong>Publish</strong><span>Draft PR</span></button>
    </div>
    <div className="mission-work-toolbar">
      {!!latest?.attempts.length && <div role="group" aria-label="Mission attempts">{latest.attempts.map(item => <button key={item.build_id} className="attempt-chip" aria-pressed={attempt?.build_id === item.build_id} onClick={() => setSelectedBuild(item.build_id)}>Attempt {item.iteration}</button>)}</div>}
      {onOpenTasks && <button className="studio-button" onClick={onOpenTasks}>Review tasks <ArrowUpRight size={16} /></button>}
    </div>
    <div className="mission-work-pane" key={`${view}-${attempt?.build_id || "none"}`}>
      {!attempt && <p role="status">{status?.configured ? "Ready to start" : "Setup required"}</p>}
      {attempt && view === "checks" && (attempt.build_state === "REVIEW" ? <VerificationPanel key={attempt.build_id} buildId={attempt.build_id} owner={false} embedded onChange={noop} refreshToken={`${attempt.verification_id}:${attempt.verification_state}`} /> : null)}
      {attempt && view === "changes" && (attempt.build_state !== "REVIEW" ? null : patch ? <Suspense fallback={<p role="status">Opening changes…</p>}><div className="team-build-diff"><DiffViewer diffText={patch.patch} diffStat={null} /></div></Suspense> : <p role="status">Loading changes…</p>)}
      {attempt && view === "publish" && <PublicationPanel key={attempt.build_id} buildId={attempt.build_id} owner={owner} />}
    </div>
    {dialog && <StudioDialog label="Start mission autopilot" busy={busy} onClose={() => setDialog(false)}><form className="task-review-form" onSubmit={event => { event.preventDefault(); void start(); }}>
      <h2>Start autopilot</h2><p>Send selected repository source and previous check output to {generationDestination(status?.provider_id)} for changes, then filtered source/assets and each patch to Vercel for isolated checks. Failed checks and uncovered criteria feed the next attempt. The current patch is checked first when available. Generation uses the selected account’s allowance; each check uses a ten-minute Hobby sandbox. GitHub publishing and browser acceptance remain separate review steps.</p>
      <div className="attempt-budget" role="group" aria-label="Attempt limit">{[1, 2, 3].map(value => <button type="button" key={value} aria-pressed={budget === value} disabled={busy} onClick={() => { setBudget(value); key.current = crypto.randomUUID(); }}>{value} {value === 1 ? "attempt" : "attempts"}</button>)}</div>
      <label className="verification-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} /> Allow generation and isolated checks</label>
      {error && <p role="alert">{error}</p>}<div><button type="button" className="studio-button" disabled={busy} onClick={() => setDialog(false)}>Cancel</button><button className="studio-button studio-button-primary" disabled={!consent || busy}>{busy ? "Starting…" : "Start mission"}</button></div>
    </form></StudioDialog>}
  </section>;
}

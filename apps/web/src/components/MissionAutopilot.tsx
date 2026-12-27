import { lazy, Suspense, useEffect, useId, useRef, useState } from "react";
import { Code2, ShieldCheck, GitPullRequest, ArrowUpRight, GitBranch, RefreshCw, X } from "lucide-react";
import { Link } from "react-router-dom";
import { autopilotApi, type AutopilotStatus } from "../api/autopilotClient";
import { generationDestination } from "../api/providerIdentity";
import { teamBuildApi, type TeamBuild } from "../api/teamBuildClient";
import { useAuth } from "../context/AuthContext";
import { StudioDialog } from "./StudioDialog";
import { PublicationPanel } from "./PublicationPanel";
import { VerificationPanel } from "./VerificationPanel";
import { EngineeringTeam } from "./EngineeringTeam";

const DiffViewer = lazy(() => import("./DiffViewer").then(module => ({ default: module.DiffViewer })));
const noop = () => {};
const active = (state?: string) => state === "BUILDING" || state === "CHECKING";
type WorkView = "changes" | "checks" | "publish";

const setupMessages = {
  repository: "Connect GitHub and select a repository in Project Files to build this plan.",
  generation: "Ask the workspace operator to enable change generation for this workspace.",
  verification: "Ask the workspace operator to configure isolated checks for this workspace.",
};

export function MissionAutopilot({ planId, repositoryPath, initialView = "checks", onOpenTasks, onOpenReview }: { planId: string; missionId: string; repositoryPath?: string; initialView?: WorkView; onOpenTasks?: () => void; onOpenReview?: () => void }) {
  const auth = useAuth();
  const owner = auth?.workspace?.role === "owner";
  const [status, setStatus] = useState<AutopilotStatus | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState(false);
  const [resumeBuildId, setResumeBuildId] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [budget, setBudget] = useState(2);
  const [parallelTasks, setParallelTasks] = useState(true);
  const [view, setView] = useState<WorkView>(initialView);
  const [selectedBuild, setSelectedBuild] = useState<string | null>(null);
  const showPatch = view === "changes";
  const [patch, setPatch] = useState<TeamBuild | null>(null);
  const key = useRef(crypto.randomUUID());
  const scope = useRef(0);
  const readinessId = useId();
  const generator = generationDestination(status?.provider_id ?? "chatgpt_plan");
  const reviewer = generationDestination(status?.reviewer_provider_id || status?.provider_id || "chatgpt_plan");
  const engineers = parallelTasks ? Math.max(1, status?.resources?.engineering_tasks ?? 1) : 1;
  const latest = status?.latest;
  const attempt = latest?.attempts.find(item => item.build_id === selectedBuild) || latest?.attempts[latest.attempts.length - 1];
  const previous = latest?.attempts.slice().reverse().find(item => attempt && item.iteration < attempt.iteration && item.verification_id);
  const readyForDecision = latest?.state === "REVIEW" && attempt === latest.attempts.at(-1)
    && attempt?.verification_state === "PASSED" && attempt.review?.state === "COMPLETED"
    && attempt.review.assessment?.verdict === "PASS";
  const reviewSummary = attempt?.review?.assessment?.summary || "";
  const reviewLead = reviewSummary.split(/(?<=[.!?])\s+/)[0];
  const setupBlocker = status?.setup_blocker;
  const readinessMessage = !status
    ? "Checking whether this workspace can run builds."
    : !status.configured
      ? (setupBlocker && setupMessages[setupBlocker]) || "This workspace needs build setup before you can start."
      : !status.worker_online
        ? "Build workers are offline. Your approved plan is saved."
        : owner
          ? "Start when you’re ready to generate changes, run isolated checks, and get an independent review."
          : "A workspace owner can start the build. You can review the approved plan and tasks now.";
  useEffect(() => { setSelectedBuild(null); }, [latest?.id]);
  useEffect(() => {
    setStatus(null); setDialog(false); setConsent(false); setPatch(null); setResumeBuildId(null);
  }, [planId, auth?.workspace?.id]);
  useEffect(() => { setView(initialView); }, [initialView, planId, auth?.workspace?.id]);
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
    // A focus refresh would invalidate the pending launch or discard its error.
    if (dialog || busy) return;
    const refresh = () => setReload(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, [dialog, busy]);
  useEffect(() => {
    setPatch(null);
    if ((!showPatch && !readyForDecision) || !attempt || attempt.build_state !== "REVIEW") return;
    let mounted = true;
    void teamBuildApi.get(attempt.build_id).then(value => { if (mounted) setPatch(value); })
      .catch(cause => { if (mounted) setError(cause instanceof Error ? cause.message : "Couldn’t load changes."); });
    return () => { mounted = false; };
  }, [attempt?.build_id, attempt?.build_state, showPatch, readyForDecision]);
  function prepareStart(retained: string | null = null) {
    if (retained !== resumeBuildId) key.current = crypto.randomUUID();
    setResumeBuildId(retained); setConsent(false); setDialog(true);
  }
  async function start() {
    if (!consent || busy) return;
    const request = scope.current;
    setBusy(true); setError(null);
    try {
      const value = resumeBuildId
        ? await autopilotApi.resume(resumeBuildId, key.current, budget, status?.provider_id || "chatgpt_plan", status?.execution_backend || "vercel", parallelTasks, status?.reviewer_provider_id ?? undefined)
        : await autopilotApi.start(planId, key.current, budget, status?.provider_id || "chatgpt_plan", status?.execution_backend || "vercel", parallelTasks, status?.reviewer_provider_id ?? undefined);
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
  async function retryReview() {
    if (!latest || busy) return;
    const request = scope.current;
    setBusy(true); setError(null);
    try {
      const value = await autopilotApi.retryReview(planId, latest.id);
      if (request === scope.current) {
        setStatus(current => current ? { ...current, latest: value } : current);
        setReload(value => value + 1);
      }
    } catch (cause) {
      if (request === scope.current) setError(cause instanceof Error ? cause.message : "Couldn’t retry review.");
    } finally { setBusy(false); }
  }
  return <section className={`mission-autopilot${readyForDecision ? " is-ready" : ""}`} aria-label="Mission autopilot">
    <header><h2>Autopilot</h2><span role="status">{readyForDecision ? "Checks and review passed" : (latest?.phase.startsWith("Reviewer:") ? "Independent review needs input" : latest?.phase.replace("in 1 attempts", "in 1 attempt")) || (status ? status.configured ? status.worker_online ? "Ready" : "Worker offline" : "Setup required" : "Loading…")}</span>
      {owner && (active(latest?.state) ? <button className="studio-button" disabled={busy} onClick={() => void stop()}>Stop</button> : <><button className="studio-button studio-button-primary" aria-describedby={!attempt ? readinessId : undefined} disabled={!status?.configured || !status.worker_online || busy} onClick={() => prepareStart()}>{latest ? "Run again" : "Start"}</button>{status?.retained_build && <button className="studio-button" disabled={!status.configured || !status.worker_online || busy} onClick={() => prepareStart(status.retained_build!.id)}>Use retained patch</button>}</>)}
    </header>
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh mission</button></p>}
    {!attempt && <div className="mission-readiness">
      <p id={readinessId}>{error && !status ? "Build availability couldn’t be checked." : readinessMessage}</p>
      {setupBlocker === "repository" && repositoryPath && <Link className="studio-button" to={repositoryPath}><GitBranch size={16} /> Open Project Files</Link>}
      {status?.configured && !status.worker_online && !error && <button className="studio-button" onClick={() => setReload(value => value + 1)}><RefreshCw size={16} /> Refresh availability</button>}
    </div>}
    {!!attempt?.tasks?.length && (readyForDecision ? <details className="mission-agent-history"><summary>{attempt.tasks.length} {attempt.tasks.length === 1 ? "engineer" : "engineers"}</summary><EngineeringTeam tasks={attempt.tasks} /></details> : <EngineeringTeam tasks={attempt.tasks} />)}
    {readyForDecision && patch?.id === attempt?.build_id && <section className="verification-panel" aria-label="Delivery summary">
      <p>{reviewLead}</p>
      {reviewLead !== reviewSummary && <details className="mission-review-details"><summary>Review details</summary><p>{reviewSummary}</p></details>}
      <ul>{patch.changes.map(change => <li key={change.path}><code>{change.path}</code></li>)}</ul>
      {owner && view !== "publish" && <button className="studio-button studio-button-primary" onClick={() => setView("publish")}>View GitHub publication <ArrowUpRight size={16} /></button>}
    </section>}
    {attempt && <div className="mission-stagebar" role="group" aria-label="Work sections">
      <button aria-pressed={view === "changes"} onClick={() => setView("changes")}><Code2 size={22} /><strong>Changes</strong><span>{attempt ? attempt.build_state === "REVIEW" ? "Ready" : attempt.build_state.toLowerCase() : "Pending"}</span></button>
      <button aria-pressed={view === "checks"} onClick={() => setView("checks")}><ShieldCheck size={22} /><strong>Checks</strong><span>{attempt?.verification_state?.toLowerCase() || "Pending"}</span></button>
      <button aria-pressed={view === "publish"} onClick={() => setView("publish")}><GitPullRequest size={22} /><strong>Publish</strong><span>Draft PR</span></button>
    </div>}
    {attempt?.review && !readyForDecision && <section className="verification-panel" aria-label="Independent review">
      <header><h2>Reviewer</h2><span role="status">{attempt.review.state === "COMPLETED" ? attempt.review.assessment?.verdict.replaceAll("_", " ").toLowerCase() : attempt.review.state.toLowerCase()}</span></header>
      {attempt.review.error_message && <p role="alert">{attempt.review.error_message}</p>}
      {onOpenReview && owner && latest?.state === "NEEDS_INPUT" && attempt.review.assessment?.verdict === "NEEDS_INPUT" && <button className="studio-button studio-button-primary" onClick={onOpenReview}>Review requested input</button>}
      {owner && latest?.state === "NEEDS_INPUT" && attempt === latest.attempts.at(-1)
        && ["FAILED", "INTERRUPTED"].includes(attempt.review.state)
        && <button className="studio-button" disabled={busy || !status?.worker_online} onClick={() => void retryReview()}>Retry review</button>}
      {owner && latest?.state === "NEEDS_INPUT" && attempt === latest.attempts.at(-1)
        && attempt.review.state === "COMPLETED" && attempt.review.assessment?.verdict === "PASS"
        && <button className="studio-button" disabled={busy || !status?.worker_online} onClick={() => void retryReview()}>Refresh task evidence</button>}
      {owner && latest?.state === "NEEDS_INPUT" && attempt === latest.attempts.at(-1)
        && attempt.review.state === "COMPLETED" && attempt.review.assessment?.verdict === "NEEDS_INPUT"
        && <button className="studio-button" disabled={busy || !status?.worker_online} onClick={() => void retryReview()}>Review again</button>}
      {attempt.review.assessment && <>
        {!readyForDecision && <p>{attempt.review.assessment.summary}</p>}
        {!!attempt.review.assessment.findings.length && <ol>{attempt.review.assessment.findings.map((finding, index) => <li key={index}><strong>{finding.path}</strong><p>{finding.problem}</p><p>{finding.requested_change}</p></li>)}</ol>}
        {!!attempt.review.assessment.remaining_requirements.length && <ul>{attempt.review.assessment.remaining_requirements.map((requirement, index) => <li key={index}>{requirement}</li>)}</ul>}
      </>}
    </section>}
    <div className="mission-work-toolbar">
      {!!latest?.attempts.length && <div role="group" aria-label="Mission attempts">{latest.attempts.map(item => <button key={item.build_id} className="attempt-chip" aria-pressed={attempt?.build_id === item.build_id} onClick={() => setSelectedBuild(item.build_id)}>Attempt {item.iteration}</button>)}</div>}
      {onOpenTasks && <button className="studio-button" onClick={onOpenTasks}>Review tasks <ArrowUpRight size={16} /></button>}
    </div>
    <div className="mission-work-pane" key={`${view}-${attempt?.build_id || "none"}`}>
      {attempt && view === "checks" && (attempt.build_state === "REVIEW" ? <VerificationPanel previous={previous} iteration={attempt.iteration} key={attempt.build_id} buildId={attempt.build_id} owner={false} embedded onChange={noop} refreshToken={`${attempt.verification_id}:${attempt.verification_state}`} /> : <p>Isolated check results appear here after a patch is ready.</p>)}
      {attempt && view === "changes" && (attempt.build_state !== "REVIEW" ? null : patch ? <Suspense fallback={<p role="status">Opening changes…</p>}><div className="team-build-diff"><DiffViewer diffText={patch.patch} diffStat={null} /></div></Suspense> : <p role="status">Loading changes…</p>)}
      {attempt && view === "publish" && <PublicationPanel key={attempt.build_id} buildId={attempt.build_id} owner={owner} />}
    </div>
    {dialog && <StudioDialog label="Start mission autopilot" className="studio-modal launch-modal" busy={busy} onClose={() => setDialog(false)}>
      <form className="launch-form" onSubmit={event => { event.preventDefault(); void start(); }}>
        <header>
          <h2>{resumeBuildId ? "Resume retained patch" : "Start autopilot"}</h2>
          <button type="button" className="icon-button" aria-label="Close launch settings" disabled={busy} onClick={() => setDialog(false)}><X size={20} /></button>
        </header>
        <section className="launch-body" aria-label="Mission settings" tabIndex={0}>
          <section className="launch-sharing">
            <h3><ShieldCheck size={18} /> Source access</h3>
            <p>{generator === reviewer ? `${generator} receives selected source and check output for generation and independent review.` : `Selected source and check output go to ${generator} for generation and ${reviewer} for independent review.`}</p>
            <p>{status?.execution_backend === "local_docker" ? "Docker on this Mac checks the filtered files and patch." : "Vercel receives filtered files and each patch for isolated checks."} Each check can run for up to 10 minutes.</p>
            <p>Review browser results and publish to GitHub separately.</p>
          </section>
          <fieldset disabled={busy}>
            <legend>Attempt limit</legend>
            <div className="attempt-budget" role="group" aria-label="Attempt limit">
              {[1, 2, 3].map(value => <button type="button" key={value} aria-pressed={budget === value}
                onClick={() => { setBudget(value); key.current = crypto.randomUUID(); }}>
                {value} {value === 1 ? "attempt" : "attempts"}
              </button>)}
            </div>
            <p>{resumeBuildId ? "Check the saved patch first, without regenerating it." : "Daftar checks any existing patch first."} {budget === 1 ? "Stop after one attempt." : "Use failed checks and unmet criteria to guide repairs."}</p>
          </fieldset>
          <section className="launch-team" aria-label="Engineering team">
            <label className="verification-consent">
              <input type="checkbox" checked={parallelTasks} disabled={busy} onChange={event => { setParallelTasks(event.target.checked); key.current = crypto.randomUUID(); }} />
              Task specialists (up to {status?.resources?.max_parallel_engineers || 2} at once)
            </label>
            {status?.resources && <dl className="mission-resource-plan" aria-label="Mission resource plan">
              <div><dt>Engineering agents</dt><dd>{engineers}</dd></div>
              <div><dt>Concurrent</dt><dd>{parallelTasks ? Math.max(1, status.resources.max_parallel_engineers) : 1}</dd></div>
              <div><dt>Reviewer</dt><dd>Independent</dd></div>
            </dl>}
            {status?.resources?.rationale && <p>{status.resources.rationale}</p>}
            <p>{resumeBuildId ? "Only repairs use engineering requests." : parallelTasks ? `Planned engineering requests: ${2 * engineers} per attempt.` : "One engineer handles the plan with two requests per attempt."} Generation, review and retries use your account allowance.</p>
          </section>
        </section>
        <footer>
          <label className="verification-consent"><input type="checkbox" checked={consent} disabled={busy} onChange={event => setConsent(event.target.checked)} /> Allow generation and isolated checks</label>
          {error && <p role="alert">{error}</p>}
          <div>
            <button type="button" className="studio-button" disabled={busy} onClick={() => setDialog(false)}>Cancel</button>
            <button type="submit" className="studio-button studio-button-primary" disabled={!consent || busy}>{busy ? "Starting…" : "Start mission"}</button>
          </div>
        </footer>
      </form>
    </StudioDialog>}
  </section>;
}

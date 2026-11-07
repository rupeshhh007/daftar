import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Download, GitBranch, Loader2, RefreshCw, Square } from "lucide-react";
import { api } from "../api/client";
import { generationDestination } from "../api/providerIdentity";
import { teamBuildApi, type TeamBuild, type TeamBuildCapability, type TeamBuildSummary } from "../api/teamBuildClient";
import { useAuth } from "../context/AuthContext";
import { VerificationPanel } from "../components/VerificationPanel";
import type { Verification } from "../api/verificationClient";
import { DiffViewer } from "../components/DiffViewer";
import { StudioSelect } from "../components/StudioSelect";
import type { RunSnapshotResponse } from "../types";

const active = (build: TeamBuild | null) => build?.state === "QUEUED" || build?.state === "GENERATING";
const labels: Record<TeamBuild["state"], string> = { QUEUED: "Queued", GENERATING: "Generating changes", REVIEW: "Review changes", FAILED: "Generation failed", CANCELLED: "Cancelled", INTERRUPTED: "Interrupted" };

export function TeamBuildPage() {
  const auth = useAuth();
  const { sessionId } = useParams();
  const [params] = useSearchParams();
  const missionId = params.get("mission");
  const planId = params.get("plan");
  const navigate = useNavigate();
  const [verification, setVerification] = useState<Verification | null>(null);
  const [mission, setMission] = useState<RunSnapshotResponse | null>(null);
  const [build, setBuild] = useState<TeamBuild | null>(null);
  const [history, setHistory] = useState<TeamBuildSummary[]>([]);
  const [capability, setCapability] = useState<TeamBuildCapability | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const key = useRef(crypto.randomUUID());
  const projectId = mission?.run.project_id || build?.project_id;
  const owner = auth?.workspace?.role === "owner";
  const testCheck = verification?.checks.find(check => check.label === "test");
  const testState = testCheck?.exit_code === 0 ? "passed" : testCheck?.exit_code != null ? "failed" : verification?.state === "PASSED" && !testCheck ? "not configured" : verification ? "not run" : (build?.tests || "not_run").replace("_", " ");
  useEffect(() => {
    let mounted = true;
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
    setLoading(true); setError(null); setVerification(null); setBuild(null); setMission(null); setHistory([]); setCapability(null);
    async function load() {
      try {
        const snapshot = missionId ? await api.getRun(missionId) : null;
        const current = sessionId ? await teamBuildApi.get(sessionId) : null;
        if (!current && snapshot && (snapshot.run.state !== "PLAN_APPROVED" || snapshot.current_plan?.id !== planId)) throw new Error("Open the latest approved plan to generate changes.");
        if (current && snapshot && (current.project_id !== snapshot.run.project_id || current.plan_id !== planId)) throw new Error("This attempt belongs to a different approved plan.");
        const project = snapshot?.run.project_id || current?.project_id;
        if (!project) return;
        const [status, attempts] = await Promise.all([teamBuildApi.capability(project), teamBuildApi.list(project)]);
        if (!mounted) return;
        const existing = !current && snapshot && attempts.items.find(item => item.plan_id === planId);
        if (existing) {
          navigate(`/app/build/${existing.id}?${new URLSearchParams({ mission: snapshot.run.id, plan: planId! })}`, { replace: true });
          return;
        }
        setMission(snapshot); setBuild(current); setCapability(status); setHistory(attempts.items);
      } catch (cause) {
        if (mounted) {
          setError(cause instanceof Error ? cause.message : "Couldn’t load this build.");
          if (cause instanceof TypeError) reconnectTimer = setTimeout(() => setReload(value => value + 1), 5000);
        }
      }
      finally { if (mounted) setLoading(false); }
    }
    void load();
    return () => { mounted = false; clearTimeout(reconnectTimer); };
  }, [missionId, planId, sessionId, reload, auth?.workspace?.id, navigate]);
  useEffect(() => {
    if (!build || !active(build)) return;
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const next = await teamBuildApi.get(build!.id);
        if (!mounted) return;
        setBuild(next);
        if (active(next)) timer = setTimeout(() => void poll(), 2000);
      } catch (cause) { if (mounted) setError(cause instanceof Error ? cause.message : "Build connection lost."); }
    }
    timer = setTimeout(() => void poll(), 1500);
    return () => { mounted = false; clearTimeout(timer); };
  }, [build?.id, Boolean(active(build)), reload]);
  async function generate() {
    if (!projectId || !planId || busy) return;
    setBusy(true); setError(null);
    try {
      const created = await teamBuildApi.create(projectId, planId, key.current, capability?.provider_id || "chatgpt_plan");
      key.current = crypto.randomUUID();
      navigate(`/app/build/${created.id}?${new URLSearchParams({ mission: missionId!, plan: planId })}`);
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t start changes."); }
    finally { setBusy(false); }
  }
  async function cancel() {
    if (!build || busy) return;
    setBusy(true);
    try { setBuild(await teamBuildApi.cancel(build.id)); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t cancel."); }
    finally { setBusy(false); }
  }
  function download() {
    if (!build?.patch) return;
    const url = URL.createObjectURL(new Blob([build.patch], { type: "text/plain" }));
    const link = document.createElement("a"); link.href = url; link.download = `daftar-${build.id}.patch`; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return <section className="team-build-page" aria-label="Build review">
    <header className="team-build-heading">
      <Link to={projectId ? `/app/projects/${projectId}` : "/app"}>← Project</Link>
      <h1>{mission?.run.title || "Build"}</h1>
      <span className="team-build-state">{build ? labels[build.state] : "Draft changes"}</span>
    </header>
    {loading && <p role="status"><Loader2 className="animate-spin" size={18} /> Loading build…</p>}
    {error && <div role="alert" className="team-build-error">{error} <button className="studio-button" onClick={() => setReload(v => v + 1)}>Retry</button></div>}
    {!loading && !projectId && !error && <p>Open an approved mission to generate its changes. <Link to="/app">Projects →</Link></p>}
    {projectId && <>
      <div className="team-build-toolbar">
        <span><GitBranch size={16} /> {build?.repository_name || "Linked GitHub repository"}{build?.base_commit && ` · ${build.base_commit.slice(0, 7)}`}</span>
        <button className="studio-button" onClick={() => setReload(v => v + 1)} disabled={busy}><RefreshCw size={16} /> Refresh</button>
        {history.length > 0 && <StudioSelect aria-label="Build attempt" value={build?.id || ""} onValueChange={id => navigate(`/app/build/${id}${missionId && planId ? `?${new URLSearchParams({ mission: missionId, plan: planId })}` : ""}`)}><option value="" disabled>Previous attempts</option>{history.filter(item => !planId || item.plan_id === planId).map(item => <option key={item.id} value={item.id}>{new Date(item.created_at).toLocaleString()} · {labels[build && item.id === build.id ? build.state : item.state]}</option>)}</StudioSelect>}
      </div>
      {!build && capability && <section className="team-build-start">
        <h2>Generate the changes</h2>
        <p>Send selected repository source to {generationDestination(capability?.provider_id)} to generate a patch. Tests and publishing are separate steps.</p>
        {!capability.configured && <p role="status">Changes worker needs setup.</p>}
        {capability.configured && !capability.worker_online && <p role="status">Changes worker offline.</p>}
        {owner ? <button className="studio-button" disabled={busy || !capability.configured || !capability.worker_online} onClick={() => void generate()}>{busy ? "Starting…" : "Generate changes"}</button> : <p>A workspace owner can start an attempt.</p>}
      </section>}
      {build && <>
        {active(build) && <div className="team-build-progress" role="status"><Loader2 className="animate-spin" size={20} /><span>{labels[build.state]}</span>{owner && <button className="studio-button" disabled={busy} onClick={() => void cancel()}><Square size={14} /> Cancel</button>}</div>}
        {build.error_message && <div role="alert" className="team-build-error">{build.error_message}{missionId && <Link className="studio-button" to={`/app/projects/${projectId}/missions/${missionId}`}>Recover mission</Link>}</div>}
        <div className="team-build-verification"><span>Tests: {testState}</span><span>Repository: unchanged</span></div>
        {build.state === "REVIEW" && <><VerificationPanel key={build.id} buildId={build.id} owner={owner} onChange={setVerification} /><p className="team-build-summary">{build.summary}</p><button className="studio-button" onClick={download}><Download size={16} /> Download patch</button><div className="team-build-diff"><DiffViewer diffText={build.patch} diffStat={null} /></div></>}
        {!active(build) && owner && missionId && planId && mission?.run.state === "PLAN_APPROVED" && mission.current_plan?.id === planId && <button className="studio-button" disabled={busy || !capability?.configured || !capability.worker_online} onClick={() => void generate()}>{busy ? "Starting…" : `New attempt with ${generationDestination(capability?.provider_id)}`}</button>}
      </>}
    </>}
  </section>;
}

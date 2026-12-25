import { PublicationPanel } from "./PublicationPanel";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { teamBuildApi, type CriterionProgress, type PlanTaskProgress } from "../api/teamBuildClient";
import { useAuth } from "../context/AuthContext";
import { useOffice } from "../context/OfficeContext";
import type { PlanResponse, PlanTaskResponse } from "../types";
import { PlannedTaskList } from "./PlannedTaskList";
import { StudioDialog } from "./StudioDialog";
import { PlanTeamTasks } from "./TaskTeamTools";

const ReviewDesk = lazy(() => import("./ReviewDesk").then(module => ({ default: module.ReviewDesk })));

export function MissionTaskProgress({ plan, missionId, reviewOnly = false }: { plan: PlanResponse; missionId: string; reviewOnly?: boolean }) {
  const auth = useAuth();
  const { events } = useOffice();
  const [progress, setProgress] = useState<PlanTaskProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selection, setSelection] = useState<{ task: PlanTaskResponse; criterion: CriterionProgress; build?: string | null } | null>(null);
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
  const savedDraft = useRef({ buildId: "", text: "", task: "" });
  const lastChange = [...events].reverse().find(event =>
    event.run_id === missionId && (event.type.startsWith("build.") || event.type.startsWith("verification.") || event.type === "task.updated" || event.type === "autopilot.updated"),
  )?.event_id;
  useEffect(() => {
    const request = ++version.current;
    setLoading(true); setError(null);
    void teamBuildApi.progress(plan.id).then(value => {
      if (request === version.current) setProgress(value);
    }).catch(cause => {
      if (request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t load task progress.");
    }).finally(() => { if (request === version.current) setLoading(false); });
    return () => { version.current++; };
  }, [plan.id, auth?.workspace?.id, lastChange, reload]);
  useEffect(() => {
    setSelection(null);
  }, [plan.id, auth?.workspace?.id]);
  useEffect(() => {
    const refresh = () => setReload(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const current = progress?.plan_id === plan.id ? progress : null;
  const canReview = auth?.workspace?.role === "owner" && current?.build_state === "REVIEW" && !loading && !error;
  const selectedNow = current?.tasks.find(t => t.task_id === selection?.task.id)?.criteria.find(c => c.index === selection?.criterion.index);
  const unchanged = canReview && selectedNow?.revision === selection?.criterion.revision && selectedNow?.status === selection?.criterion.status && selection?.build === current?.build_id;
  function inspect(task: PlanTaskResponse, criterion: CriterionProgress) {
    setEvidence("");
    setSelection({ task, criterion, build: current?.build_id });
  }
  async function save() {
    if (!unchanged || !selection || !current?.build_id || busy) return;
    const request = version.current;
    setBusy(true); setError(null);
    try {
      const value = await teamBuildApi.review(current.build_id, selection.task.id, selection.criterion.index, {
        verified: !["VERIFIED", "REVIEWED"].includes(selection.criterion.status), evidence,
        expected_revision: selection.criterion.revision,
      });
      if (request === version.current) setProgress(value);
      setSelection(null);
    } catch (cause) {
      if (request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t save this review.");
    } finally { setBusy(false); }
  }
  return <>
    <div className="task-progress-toolbar">
      {loading && <span role="status">Loading progress…</span>}
      {current?.build_id && <Link className="studio-button" to={`/app/build/${current.build_id}?${new URLSearchParams({ mission: missionId, plan: plan.id })}`}>Review patch →</Link>}
      {current && !current.build_id && <span>No build attempt</span>}
    </div>
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => { setSelection(null); setReload(value => value + 1); }}>Refresh progress</button></p>}
    {reviewOnly && current?.build_id && current.build_state === "REVIEW" && <>
      <Suspense fallback={<p role="status">Opening review desk…</p>}>
      <ReviewDesk savedDraft={savedDraft} key={current.build_id} plan={plan} progress={current} canReview={canReview}
        onReview={inspect} />
      </Suspense>
      <PublicationPanel key={current.build_id + current.tasks.flatMap(t => t.criteria.map(c => c.revision)).join(",")} buildId={current.build_id} owner={auth?.workspace?.role === "owner"} />
    </>}
    {reviewOnly ? <PlannedTaskList tasks={plan.tasks} progress={current?.tasks} canReview={Boolean(canReview)} onReview={inspect} /> : <PlanTeamTasks key={plan.id} planId={plan.id} change={lastChange}>{footer => <PlannedTaskList tasks={plan.tasks} progress={current?.tasks} canReview={Boolean(canReview)} onReview={inspect} renderTaskFooter={footer} />}</PlanTeamTasks>}
    {selection && <StudioDialog label={["VERIFIED", "REVIEWED"].includes(selection.criterion.status) ? "Reopen criterion" : "Verify criterion"} busy={busy} onClose={() => setSelection(null)}>
      <form className="task-review-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        {!unchanged && !loading && <p role="alert">Review changed or unavailable. Close and inspect the latest patch.</p>}
        <h2>{["VERIFIED", "REVIEWED"].includes(selection.criterion.status) ? "Reopen criterion" : "Verify criterion"}</h2>
        <p>{selection.task.acceptance_criteria[selection.criterion.index]}</p>
        <label htmlFor="criterion-evidence">{["VERIFIED", "REVIEWED"].includes(selection.criterion.status) ? "Reason for reopening" : "Verification evidence"}</label>
        <textarea id="criterion-evidence" required minLength={10} maxLength={2000} value={evidence} onChange={event => setEvidence(event.target.value)} disabled={busy} />
        <div><button type="button" className="studio-button" disabled={busy} onClick={() => setSelection(null)}>Cancel</button><button className="studio-button studio-button-primary" disabled={!unchanged || busy || evidence.trim().length < 10}>{busy ? "Saving…" : "Save review"}</button></div>
      </form>
    </StudioDialog>}
  </>;
}

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { teamBuildApi, type CriterionProgress, type PlanTaskProgress } from "../api/teamBuildClient";
import { useAuth } from "../context/AuthContext";
import { useOffice } from "../context/OfficeContext";
import type { PlanResponse, PlanTaskResponse } from "../types";
import { PlannedTaskList } from "./PlannedTaskList";
import { StudioDialog } from "./StudioDialog";
import { PlanTeamTasks } from "./TaskTeamTools";

export function MissionTaskProgress({ plan, missionId, reviewOnly = false }: { plan: PlanResponse; missionId: string; reviewOnly?: boolean }) {
  const auth = useAuth();
  const { events } = useOffice();
  const [progress, setProgress] = useState<PlanTaskProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [loading, setLoading] = useState(true);
  const [selection, setSelection] = useState<{ task: PlanTaskResponse; criterion: CriterionProgress } | null>(null);
  const [evidence, setEvidence] = useState("");
  const [busy, setBusy] = useState(false);
  const version = useRef(0);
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
  async function save() {
    if (!selection || !current?.build_id || busy) return;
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
    {reviewOnly ? <PlannedTaskList tasks={plan.tasks} progress={current?.tasks} canReview={Boolean(canReview)} onReview={(task, criterion) => { setEvidence(""); setSelection({ task, criterion }); }} /> : <PlanTeamTasks key={plan.id} planId={plan.id} change={lastChange}>{footer => <PlannedTaskList tasks={plan.tasks} progress={current?.tasks} canReview={Boolean(canReview)} onReview={(task, criterion) => { setEvidence(""); setSelection({ task, criterion }); }} renderTaskFooter={footer} />}</PlanTeamTasks>}
    {selection && <StudioDialog label={["VERIFIED", "REVIEWED"].includes(selection.criterion.status) ? "Reopen criterion" : "Verify criterion"} busy={busy} onClose={() => setSelection(null)}>
      <form className="task-review-form" onSubmit={event => { event.preventDefault(); void save(); }}>
        <h2>{["VERIFIED", "REVIEWED"].includes(selection.criterion.status) ? "Reopen criterion" : "Verify criterion"}</h2>
        <p>{selection.task.acceptance_criteria[selection.criterion.index]}</p>
        <label htmlFor="criterion-evidence">{["VERIFIED", "REVIEWED"].includes(selection.criterion.status) ? "Reason for reopening" : "Verification evidence"}</label>
        <textarea id="criterion-evidence" required minLength={10} maxLength={2000} value={evidence} onChange={event => setEvidence(event.target.value)} disabled={busy} />
        <div><button type="button" className="studio-button" disabled={busy} onClick={() => setSelection(null)}>Cancel</button><button className="studio-button studio-button-primary" disabled={busy || evidence.trim().length < 10}>{busy ? "Saving…" : "Save review"}</button></div>
      </form>
    </StudioDialog>}
  </>;
}

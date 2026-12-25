import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Check, Circle, AlertCircle } from "lucide-react";
import type { components } from "@daftar/contracts";
import { autopilotApi, type AutopilotStatus } from "../api/autopilotClient";
import { teamBuildApi, type PlanTaskProgress } from "../api/teamBuildClient";

import { EngineeringTeam } from "./EngineeringTeam";
import { isTeamMode } from "../api/teamClient";

type Snapshot = components["schemas"]["RunSnapshotResponse"];
export function taskEvidence(criteria: components["schemas"]["CriterionProgress"][], expected: number) {
  if (!expected || criteria.length !== expected || new Set(criteria.map(c => c.index)).size !== expected || criteria.some(c => c.index < 0 || c.index >= expected)) return "Pending";
  if (criteria.every(c => c.status === "VERIFIED")) return "Verified";
  if (criteria.every(c => c.status === "REVIEWED" || c.status === "VERIFIED")) return "Reviewed";
  if (criteria.some(c => c.status === "NOT_ADDRESSED")) return "Needs work";
  if (criteria.some(c => c.status === "PROPOSED")) return "Proposed";
  return "Pending";
}

export function OfficeMissionDesk({ snapshot, projectId, connected, preview = false, role }: {
  snapshot: Snapshot | null; projectId: string; connected: boolean; preview?: boolean; role?: string;
}) {
  const plan = snapshot?.current_plan;
  const [data, setData] = useState<{ progress: PlanTaskProgress; status: AutopilotStatus } | null>(null);
  const [error, setError] = useState(false);
  useEffect(() => {
    setData(null); setError(false);
    if (!plan || preview || !connected || !isTeamMode()) return;
    let alive = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const [progress, status] = await Promise.all([teamBuildApi.progress(plan!.id), autopilotApi.status(plan!.id)]);
        if (alive) { setData({ progress, status }); setError(false); }
      } catch { if (alive) setError(true); }
      if (alive) timer = setTimeout(() => void refresh(), 5000);
    }
    void refresh();
    return () => { alive = false; clearTimeout(timer); };
  }, [plan?.id, connected, preview]);
  const projectHref = `/app/projects/${projectId}${preview ? "?preview=true" : ""}`;
  const href = `/app/projects/${projectId}/missions/${snapshot?.run.id}${preview ? "?preview=true" : ""}`;
  if (!snapshot) return <section className="office-mission-desk">
    <h2>No mission selected</h2>
    <Link className="office-primary" to={`${projectHref}#missions`}>Choose a mission <ArrowUpRight size={18} /></Link>
  </section>;
  const currentData = connected && !preview && !error && data?.progress.plan_id === plan?.id ? data : null;
  const latest = currentData?.status.latest;
  const attempt = latest?.attempts.at(-1);
  const ready = latest?.state === "REVIEW" && attempt?.verification_state === "PASSED"
    && attempt.review?.state === "COMPLETED" && attempt.review.assessment?.verdict === "PASS";
  const needsReview = latest?.state === "NEEDS_INPUT" && attempt?.review?.assessment?.verdict === "NEEDS_INPUT";
  const failedChecks = attempt?.verification_state === "FAILED";
  const actionHref = needsReview ? `${href}#review`
    : ready ? `${href}?work=changes`
    : snapshot.pending_approval || failedChecks ? href : `${href}#tasks`;
  const tasks = plan?.tasks.filter(task => !role || task.assignee_role === role) || [];
  const stateLabel = snapshot.pending_approval ? "Plan needs your approval"
    : ready ? "Checks and review passed"
    : latest?.state === "REVIEW" ? "Review pending"
    : latest?.state === "NEEDS_INPUT" ? "Needs your input"
    : latest?.state === "CHECKING" ? "Running checks"
    : latest?.state === "BUILDING" ? "Building"
    : latest?.state === "FAILED" ? "Build failed"
    : latest?.state === "CANCELLED" ? "Stopped"
    : snapshot.run.state === "PLAN_APPROVED" ? "Plan approved" : snapshot.run.state.toLowerCase().replaceAll("_", " ");
  return <section className="office-mission-desk" aria-label="Mission desk">
    <div className="office-section-line"><span>Mission</span><Link to={`${projectHref}#missions`}>All missions <ArrowUpRight size={14} /></Link></div>
    <h2>{snapshot.run.title || snapshot.run.request_text.split("\n").find(line => line.trim())?.replace(/^#+\s*/, "").slice(0, 120) || "Mission"}</h2>
    <div className={`office-mission-state${!connected || error ? " is-offline" : ""}`} role="status">
      {!connected || error ? <AlertCircle size={17} /> : <Circle size={15} />}
      {preview ? "Sample mission" : !connected ? "Connection lost" : error ? "Progress unavailable" : plan && !currentData && isTeamMode() ? "Loading progress…" : stateLabel}
    </div>
    {currentData && connected && !error && <ol className="office-pipeline" aria-label="Mission stages">
      {[{ label: "Plan", done: snapshot.run.state === "PLAN_APPROVED" },
        { label: "Patch", done: attempt?.build_state === "REVIEW" },
        { label: "Checks", done: attempt?.verification_state === "PASSED" },
        { label: "Review", done: attempt?.review?.state === "COMPLETED" && attempt.review.assessment?.verdict === "PASS" }].map(stage =>
        <li key={stage.label} data-done={stage.done || undefined}><span>{stage.done ? <Check size={15} /> : <Circle size={15} />}</span>{stage.label}</li>)}
    </ol>}
    {plan && <div className="office-plan-tasks">
      <div className="office-section-line"><span>{role ? "Assigned tasks" : "Tasks"}</span><span>{tasks.length}</span></div>
      {tasks.length === 0 && <p>No tasks assigned to this role.</p>}
      {tasks.map(task => {
        const progress = connected && !error && !preview ? currentData?.progress.tasks.find(p => p.task_id === task.id) : null;
        const evidence = preview ? "Sample" : !connected ? "Offline" : error ? "Unavailable" : !currentData && isTeamMode() ? "Loading…" : progress ? taskEvidence(progress.criteria, task.acceptance_criteria.length) : "Pending";
        const checked = evidence === "Reviewed" || evidence === "Verified";
        return <Link className="office-plan-task" to={`${href}#tasks`} key={task.id}>
          <span className={`office-task-check${checked ? " is-checked" : ""}`} aria-label={checked ? evidence : "Not completed"}>{checked ? <Check size={14} /> : task.ordinal}</span>
          <span><strong>{task.title}</strong><small>{task.assignee_role.toLowerCase().replaceAll("_", " ")}</small></span>
          <span className="office-evidence">{evidence}</span>
        </Link>;
      })}
    </div>}
    <Link className="office-primary" to={actionHref}>{snapshot.pending_approval ? "Review plan" : ready ? "Review changes" : needsReview ? "Review requested input" : failedChecks ? "Inspect failed checks" : "Open mission"}<ArrowUpRight size={18} /></Link>
    {attempt?.tasks && <EngineeringTeam office tasks={connected && !error ? attempt.tasks : attempt.tasks.map(task => ({ ...task, active: false }))} />}
  </section>;
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { taskCollaborationApi, type PlanCollaboration, type TaskComment } from "../api/taskCollaborationClient";
import { useAuth } from "../context/AuthContext";
import type { PlanTaskResponse } from "../types";
import { StudioSelect } from "./StudioSelect";

export function PlanTeamTasks({ planId, change, children }: { planId: string; change?: string; children: (footer: (task: PlanTaskResponse) => ReactNode) => ReactNode }) {
  const auth = useAuth();
  const [data, setData] = useState<PlanCollaboration | null>(null);
  const loadedWorkspace = useRef<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!auth?.enabled) return;
    let mounted = true;
    setError(null);
    void taskCollaborationApi.plan(planId).then(value => { if (mounted) { loadedWorkspace.current = auth?.workspace?.id; setData(value); } })
      .catch(cause => { if (mounted) setError(cause instanceof Error ? cause.message : "Couldn’t load teammates."); });
    return () => { mounted = false; };
  }, [planId, auth?.enabled, auth?.workspace?.id, change, reload]);
  useEffect(() => {
    const refresh = () => setReload(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => window.removeEventListener("focus", refresh);
  }, []);
  const current = data?.plan_id === planId && loadedWorkspace.current === auth?.workspace?.id ? data : null;
  return <>
    {auth?.enabled && error && <p role="alert">{error} <button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh teammates</button></p>}
    {children(task => auth?.enabled && current ? <TaskTeamTools key={task.id} task={task} data={current} change={change} refresh={() => setReload(value => value + 1)} /> : null)}
  </>;
}

function TaskTeamTools({ task, data, change, refresh }: { task: PlanTaskResponse; data: PlanCollaboration; change?: string; refresh: () => void }) {
  const auth = useAuth();
  const assignment = data.assignments.find(item => item.task_id === task.id);
  const owner = auth?.workspace?.role === "owner";
  const userId = auth?.session?.user?.id;
  const assigned = data.members.find(member => member.id === assignment?.assigned_user_id);
  const [open, setOpen] = useState(false);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const version = useRef(0);
  const key = useRef(crypto.randomUUID());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, [task.id]);
  useEffect(() => {
    const request = ++version.current;
    if (!open) return;
    setLoading(true); setError(null);
    void taskCollaborationApi.comments(task.id).then(page => {
      if (request === version.current) { setComments(page.items); setCursor(page.older_than); }
    }).catch(cause => { if (request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t load discussion."); })
      .finally(() => { if (request === version.current) setLoading(false); });
    return () => { version.current++; };
  }, [task.id, open, change, reload]);
  async function assign(id: string | null) {
    if (!assignment || busy) return;
    setBusy(true); setError(null);
    try { await taskCollaborationApi.assign(task.id, id, assignment.revision); refresh(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Couldn’t assign task."); refresh(); }
    finally { setBusy(false); }
  }
  async function older() {
    if (!cursor || loading) return;
    const request = version.current;
    setLoading(true); setError(null);
    try {
      const page = await taskCollaborationApi.comments(task.id, cursor);
      if (request === version.current) { setComments(current => [...page.items, ...current.filter(row => !page.items.some(item => item.id === row.id))]); setCursor(page.older_than); }
    } catch (cause) { if (request === version.current) setError(cause instanceof Error ? cause.message : "Couldn’t load older comments."); }
    finally { if (request === version.current) setLoading(false); }
  }
  async function post() {
    if (busy || !body.trim()) return;
    setBusy(true); setError(null);
    try {
      const saved = await taskCollaborationApi.comment(task.id, body.trim(), key.current);
      key.current = crypto.randomUUID();
      if (alive.current) { setBody(""); setComments(current => [...current.filter(row => row.id !== saved.id), saved]); refresh(); }
    } catch (cause) { if (alive.current) setError(cause instanceof Error ? cause.message : "Couldn’t save comment."); }
    finally { setBusy(false); }
  }
  return <section className="task-team-tools" aria-label={`Team: ${task.title}`}>
    <div className="task-owner">
      {owner ? <StudioSelect aria-label={`Teammate: ${task.title}`} disabled={busy} value={assignment?.assigned_user_id || ""} onValueChange={id => void assign(id || null)}><option value="">No teammate</option>{data.members.map(member => <option key={member.id} value={member.id}>{member.email}</option>)}</StudioSelect> : <>
        <span>{assigned?.email || "No teammate"}</span>
        {userId && (!assignment?.assigned_user_id || assignment.assigned_user_id === userId) && <button className="studio-button" disabled={busy} onClick={() => void assign(assignment?.assigned_user_id ? null : userId)}>{assignment?.assigned_user_id ? "Release task" : "Claim task"}</button>}
      </>}
    </div>
    <details open={open} onToggle={event => setOpen(event.currentTarget.open)}><summary>Discussion</summary>
      {open && <div className="task-discussion">
        {loading && <span role="status">Loading comments…</span>}
        {cursor && <button className="studio-button" disabled={loading} onClick={() => void older()}>Older comments</button>}
        <ol aria-label="Task comments">{comments.map(comment => <li key={comment.id}><header><strong>{comment.author_email}</strong><time dateTime={comment.created_at}>{new Date(comment.created_at).toLocaleString()}</time></header><p>{comment.body}</p></li>)}</ol>
        {!loading && !error && !comments.length && <p>No comments yet</p>}
        <form onSubmit={event => { event.preventDefault(); void post(); }}><textarea aria-label={`Comment on ${task.title}`} maxLength={4000} required value={body} disabled={busy} onChange={event => { setBody(event.target.value); key.current = crypto.randomUUID(); }} /><button className="studio-button" disabled={busy || !body.trim()}>{busy ? "Saving…" : "Comment"}</button></form>
      </div>}
    </details>
    {error && <p role="alert">{error} <button className="studio-button" onClick={() => { refresh(); setReload(value => value + 1); }}>Refresh task</button></p>}
  </section>;
}

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw, UserPlus } from "lucide-react";
import { projectTeamApi, type ProjectTeam } from "../api/projectTeamClient";
import { useAuth } from "../context/AuthContext";
import { StudioSelect } from "./StudioSelect";
import { StudioDialog } from "./StudioDialog";

export function ProjectTeamPanel({ projectId }: { projectId: string }) {
  const auth = useAuth();
  const me = auth?.session?.user?.id;
  const owner = auth?.workspace?.role === "owner";
  const [data, setData] = useState<ProjectTeam | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [candidate, setCandidate] = useState("");
  const [removing, setRemoving] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const epoch = useRef(0);
  const pending = useRef(false);
  const current = data?.project_id === projectId ? data : null;
  useEffect(() => {
    pending.current = false; setBusy(null); setCandidate(""); setRemoving(null); setData(null);
    return () => { epoch.current++; };
  }, [projectId, auth?.workspace?.id]);
  useEffect(() => {
    if (pending.current) return;
    const request = ++epoch.current;
    let active = true;
    setError(null);
    void projectTeamApi.get(projectId).then(next => {
      if (active && request === epoch.current) setData(next);
    }).catch(cause => {
      if (active && request === epoch.current) setError(cause instanceof Error ? cause.message : "Couldn’t load the project team.");
    });
    return () => { active = false; };
  }, [projectId, auth?.workspace?.id, reload]);
  useEffect(() => {
    const refresh = () => { if (!pending.current && !document.hidden) setReload(value => value + 1); };
    window.addEventListener("focus", refresh);
    const timer = setInterval(refresh, 10000);
    return () => { clearInterval(timer); window.removeEventListener("focus", refresh); };
  }, []);
  async function change(user: string, add: boolean) {
    if (pending.current) return;
    pending.current = true;
    const request = ++epoch.current;
    setBusy(user); setError(null);
    try {
      const next = await (add ? projectTeamApi.add : projectTeamApi.remove)(projectId, user);
      if (request === epoch.current) { setData(next); setCandidate(""); setRemoving(null); }
    } catch (cause) {
      if (request === epoch.current) setError(cause instanceof Error ? cause.message : "Couldn’t update the project team.");
    } finally {
      if (request === epoch.current) { pending.current = false; setBusy(null); }
    }
  }
  const joined = current?.members.some(member => member.id === me);
  const target = current?.members.find(member => member.id === removing);
  return <section className="project-team-panel" aria-label="Project team">
    <header><h2>Project team{current && <span>{current.members.length}</span>}</h2><div>
      <button className="studio-button" aria-label="Refresh project team" disabled={!!busy} onClick={() => setReload(value => value + 1)}><RefreshCw size={16} /></button>
      {owner && <Link className="studio-button" to="/app/team"><UserPlus size={16} />Invite teammate</Link>}
    </div></header>
    {error && !removing && <p role="alert">{error}</p>}
    {!current && !error && <p role="status">Loading team…</p>}
    {current && <>
      {me && !joined && <button className="studio-button studio-button-primary" disabled={!!busy} onClick={() => void change(me, true)}>Join project</button>}
      {owner && current.available.length > 0 && <div className="project-team-add">
        <StudioSelect aria-label="Add project teammate" disabled={!!busy} value={candidate} onValueChange={setCandidate}>
          <option value="">Choose teammate</option>{current.available.map(member => <option key={member.id} value={member.id}>{member.email}</option>)}
        </StudioSelect>
        <button className="studio-button" disabled={!candidate || !!busy} onClick={() => void change(candidate, true)}>Add to project</button>
      </div>}
      {current.members.length ? <ul className="project-team-members">{current.members.map(member => <li key={member.id}>
        <span className="project-team-avatar" aria-hidden="true">{member.email[0]?.toUpperCase()}</span>
        <div><strong>{member.email}</strong><span>{member.id === me ? "You" : member.role === "owner" ? "Owner" : "Teammate"}</span></div>
        {(owner || member.id === me) && <button className="studio-button" disabled={!!busy} aria-label={`Remove ${member.email} from project`} onClick={() => setRemoving(member.id)}>{member.id === me ? "Leave project" : "Remove"}</button>}
      </li>)}</ul> : <p>No teammates yet</p>}
    </>}
    {target && <StudioDialog label="Leave project team" busy={!!busy} onClose={() => { setRemoving(null); setError(null); }}><div>
      <h3>Remove {target.email} from this project?</h3><p>Their assigned tasks will be released. Discussions and task history stay available.</p>
      {error && <p role="alert">{error}</p>}
      <div className="team-confirm-actions"><button className="studio-button" disabled={!!busy} onClick={() => setRemoving(null)}>Cancel</button>
        <button className="studio-button studio-button-primary" disabled={!!busy} onClick={() => void change(target.id, false)}>{busy ? "Removing…" : "Remove and release tasks"}</button></div>
    </div></StudioDialog>}
  </section>;
}

import { useEffect, useState } from "react";
import type { components } from "@daftar/contracts";
import { teamRequest } from "../api/teamClient";
import { OfficePerson } from "./OfficePerson";
import { AgentPixelAvatar } from "./AgentPixelAvatar";

export type EngineeringTask = components["schemas"]["BuildTaskResponse"];
const labels: Record<string, string> = {
  QUEUED: "Queued", SELECTING: "Selecting source", RUNNING: "Drafting changes",
  PROPOSED: "Proposed", FAILED: "Failed", BLOCKED: "Blocked", CANCELLED: "Stopped",
  INTERRUPTED: "Interrupted",
};

export function EngineeringTeam({ tasks, office = false }: { tasks: EngineeringTask[]; office?: boolean }) {
  if (!tasks.length) return null;
  return <section className="engineering-team" aria-label="Engineering team">
    <h3>{office ? "Specialist proposals" : "Engineering team"}</h3>
    <ol>{tasks.map(task => <li key={task.id}><details>
      <summary>{office ? <OfficePerson role="ENGINEER" /> : <AgentPixelAvatar role="ENGINEER" variant="face" size={24} />}
        <span className="engineering-task-title"><strong>Engineer {task.ordinal}</strong><span>{task.title}</span></span>
        <span role="status" className={task.active ? "specialist-active" : ""}>{
          ["RUNNING", "SELECTING"].includes(task.state) && !task.active
            ? "Worker disconnected" : labels[task.state] || task.state
        }</span>
      </summary>
      {!!task.dependencies.length && <p>After {task.dependencies.map(n => `Engineer ${n}`).join(", ")}</p>}
      {!!task.write_paths.length && <ul>{task.write_paths.map(path => <li key={path}><code>{path}</code></li>)}</ul>}
      {task.summary && <p>{task.summary}</p>}
      {task.error_message && <p role="alert">{task.error_message}</p>}
    </details></li>)}</ol>
  </section>;
}

export function OfficeEngineeringTeam({ projectId }: { projectId: string }) {
  const [tasks, setTasks] = useState<EngineeringTask[]>([]);
  const [error, setError] = useState(false);
  useEffect(() => {
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    setTasks([]); setError(false);
    async function load() {
      try {
        const next = await teamRequest<EngineeringTask[]>(`/projects/${projectId}/engineering-team`);
        if (mounted) { setTasks(next); setError(false); }
      } catch { if (mounted) setError(true); }
      if (mounted) timer = setTimeout(() => void load(), 5000);
    }
    void load();
    return () => { mounted = false; clearTimeout(timer); };
  }, [projectId]);
  return <>{error && <p role="status">Engineering team connection lost</p>}<EngineeringTeam tasks={error ? tasks.map(task => ({ ...task, active: false })) : tasks} /></>;
}

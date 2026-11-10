import type { OfficeCanvasProps } from "../types";
import peopleUrl from "../assets/office-people.png";

const roles = ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"];
const statuses = { ACTIVE: "Working", IDLE: "Idle", WAITING_FOR_APPROVAL: "Waiting for approval", ERROR: "Needs attention", NOT_ACTIVATED: "Not activated" };

export function AccessibleOfficeFallback({ agents, selectedAgentId, onSelectAgent }: OfficeCanvasProps) {
  return <section aria-label="Accessible office team" className="office-fallback">
    <h2>Team</h2>
    {!Object.keys(agents).length && <p>No agents available</p>}
    <ul>{Object.values(agents).map(agent => <li key={agent.id}>
      <button type="button" aria-pressed={selectedAgentId === agent.id} onClick={() => onSelectAgent?.(agent.id)}>
        <span aria-hidden="true" className="office-person" style={{ backgroundImage: `url(${peopleUrl})`, backgroundPosition: `${Math.max(0, roles.indexOf(agent.role)) * 100 / 3}% center` }} />
        <span><strong>{agent.displayName}</strong>{agent.currentActivity && agent.currentActivity.toLowerCase().replaceAll("_", " ") !== statuses[agent.status].toLowerCase() && <span>{agent.currentActivity.replaceAll("_", " ")}</span>}</span>
        <span>{statuses[agent.status]}</span>
      </button>
    </li>)}</ul>
  </section>;
}

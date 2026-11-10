import React from "react";
import { SubsectionArt } from "./SubsectionArt";
import { X } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { AgentPixelAvatar } from "./AgentPixelAvatar";
import { StatusBadge } from "./StatusBadge";

export const AgentDetailsPanel: React.FC<{ showEmpty?: boolean }> = ({
  showEmpty = false,
}) => {
  const { selectedAgent, selectAgent, events } = useOffice();
  if (!selectedAgent)
    return showEmpty ? (
      <div className="agent-unselected" aria-hidden="true">
        <SubsectionArt kind="directory" />
      </div>
    ) : null;
  const agentEvents = events.filter(
    (event) =>
      event.agent_id === selectedAgent.id ||
      event.payload.role === selectedAgent.role,
  );
  return (
    <section
      key={selectedAgent.id}
      className="agent-dossier subsection-enter"
      aria-label={`${selectedAgent.displayName} details`}
    >
      <header>
        <AgentPixelAvatar role={selectedAgent.role} variant="face" size={48} />
        <div>
          <h3>{selectedAgent.displayName}</h3>
          <StatusBadge status={selectedAgent.status} type="agent" size="sm" />
        </div>
        <button
          type="button"
          className="icon-button"
          onClick={() => selectAgent(null)}
          aria-label="Close agent inspector"
        >
          <X size={17} />
        </button>
      </header>
      <p className="agent-station">{selectedAgent.stationName}</p>
      <p className="agent-assignment">
        {selectedAgent.activeRunId
          ? selectedAgent.bubbleText || "Mission assigned"
          : "No mission assigned"}
      </p>
      {agentEvents.length ? (
        <ol className="agent-event-index" aria-label="Agent events">
          {agentEvents
            .slice(-8)
            .reverse()
            .map((event) => (
              <li key={event.event_id || `${event.run_id}_${event.run_seq}`}>
                <span>{event.type.replace(/[._]/g, " ")}</span>
                <time dateTime={event.occurred_at}>
                  {new Date(event.occurred_at).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
              </li>
            ))}
        </ol>
      ) : (
        <p className="agent-no-events">No events yet</p>
      )}
    </section>
  );
};

import React from "react";
import { ArrowUpRight } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { AgentPixelAvatar } from "./AgentPixelAvatar";

interface AgentRosterProps {
  theme?: "paper" | "dark";
  showTitle?: boolean;
}

export const AgentRoster: React.FC<AgentRosterProps> = ({
  theme = "paper",
  showTitle = true,
}) => {
  const { agents } = useProjects();
  const { agentsState, selectedAgentId, selectAgent } = useOffice();

  const isPaper = theme === "paper";

  return (
    <div
      className={
        isPaper
          ? "agent-roster border border-studio-line bg-white rounded-2xl p-5 space-y-3 font-sans shadow-xs"
          : "border border-studio-line bg-studio-paper rounded-xl p-5 space-y-3 font-sans"
      }
    >
      {showTitle && (
        <>
          <div
            className={`flex items-center justify-between pb-2 border-b ${
              isPaper ? "border-studio-line" : "border-studio-line"
            }`}
          >
            <h3
              className={`font-bold text-sm ${
                isPaper
                  ? "font-serif text-lg text-studio-ink"
                  : "text-studio-ink"
              }`}
            >
              Agent Team
            </h3>
            <span
              className={`text-xs ${
                isPaper ? "font-mono text-studio-muted" : "text-studio-muted"
              }`}
            >
              {agents.length} agents
            </span>
          </div>
        </>
      )}
      <div className="space-y-1">
        {agents.map((agent) => {
          const liveState = agentsState[agent.id];
          const isSelected = selectedAgentId === agent.id;
          const status =
            liveState?.status || (agent.enabled ? "IDLE" : "NOT_ACTIVATED");
          const statusLabel =
            status === "ACTIVE"
              ? "Working"
              : status === "WAITING_FOR_APPROVAL"
                ? "Awaiting approval"
                : status === "NOT_ACTIVATED"
                  ? "Inactive"
                  : status === "ERROR"
                    ? "Error"
                    : "Idle";

          return (
            <button
              key={agent.id}
              type="button"
              onClick={() => selectAgent(agent.id)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  selectAgent(agent.id);
                }
              }}
              aria-label={`Select agent ${agent.display_name}`}
              aria-pressed={isSelected}
              className={`w-full p-2.5 rounded-xl text-left transition-colors flex items-center justify-between gap-3 ${
                isSelected
                  ? isPaper
                    ? "bg-studio-surface border border-studio-ink text-studio-ink"
                    : "bg-studio-paper border border-studio-blue/50 text-studio-ink"
                  : isPaper
                    ? "hover:bg-studio-paper text-studio-ink"
                    : "hover:bg-studio-paper text-studio-ink"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center p-0.5 shrink-0 overflow-hidden ${
                    isPaper
                      ? "bg-studio-paper border border-studio-line"
                      : "bg-studio-paper border border-studio-line"
                  }`}
                >
                  <AgentPixelAvatar
                    role={agent.role}
                    variant="face"
                    size={24}
                  />
                </div>

                <span className="truncate text-xs font-semibold text-studio-ink">
                  {agent.display_name}
                </span>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div
                  className={`flex items-center gap-1.5 text-xs ${
                    isPaper
                      ? "font-mono text-studio-muted"
                      : "text-studio-muted"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      status === "ACTIVE"
                        ? "bg-blue-500"
                        : status === "WAITING_FOR_APPROVAL"
                          ? "bg-amber-500"
                          : "bg-studio-muted"
                    }`}
                  />
                  <span className="capitalize">{statusLabel}</span>
                </div>
                <ArrowUpRight
                  className="w-4 h-4 text-studio-muted"
                  aria-hidden="true"
                />
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

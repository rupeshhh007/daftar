import React from "react";
import { Bot } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { StatusBadge } from "./StatusBadge";

export const AgentRoster: React.FC = () => {
  const { agents } = useProjects();
  const { agentsState, selectedAgentId, selectAgent } = useOffice();

  return (
    <div className="bg-graphite-900 border border-graphite-750 rounded-xl p-5 shadow-sm">
      <div className="flex items-center justify-between pb-4 border-b border-graphite-750 mb-4">
        <div className="flex items-center gap-2">
          <Bot className="w-4 h-4 text-accent-lime" />
          <h3 className="text-sm font-semibold text-offwhite tracking-tight">AI Agent Roster</h3>
        </div>
        <span className="text-xs font-mono text-offwhite-subtle">
          {agents.filter((a) => a.enabled).length} of {agents.length} Active
        </span>
      </div>

      <div className="space-y-2.5">
        {agents.map((agent) => {
          const liveState = agentsState[agent.id];
          const isSelected = selectedAgentId === agent.id;
          const status = liveState?.status || agent.status;

          return (
            <div
              key={agent.id}
              onClick={() => selectAgent(agent.id)}
              className={`p-3.5 rounded-lg border transition-all cursor-pointer flex flex-col justify-between ${
                isSelected
                  ? "bg-graphite-800 border-accent-lime/60 shadow-md shadow-accent-lime/5"
                  : "bg-graphite-850 hover:bg-graphite-800 border-graphite-750"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-offwhite">
                      {agent.display_name}
                    </span>
                    <StatusBadge status={agent.role} type="role" size="sm" />
                  </div>
                  <p className="text-[11px] text-offwhite-muted font-mono mt-0.5">
                    {liveState?.stationName || "Daftar Floor"}
                  </p>
                </div>
                <StatusBadge status={status} type="agent" size="sm" />
              </div>

              <div className="mt-3 pt-2.5 border-t border-graphite-750/70 flex items-center justify-between text-[11px] font-mono text-offwhite-subtle">
                <span>Persona: {agent.persona_version}</span>
                {liveState?.currentActivity ? (
                  <span className="text-accent-lime truncate max-w-[120px]">
                    {liveState.currentActivity.replace(/_/g, " ")}
                  </span>
                ) : (
                  <span>{agent.enabled ? "Ready" : "Off-duty (M1)"}</span>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

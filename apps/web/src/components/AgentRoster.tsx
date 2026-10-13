import React from "react";
import { Users } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { AgentPixelAvatar } from "./AgentPixelAvatar";
import { StatusBadge } from "./StatusBadge";

export const AgentRoster: React.FC = () => {
  const { agents } = useProjects();
  const { agentsState, selectedAgentId, selectAgent } = useOffice();

  return (
    <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4">
      <div className="flex items-center justify-between pb-3 border-b border-workspace-border">
        <div className="flex items-center gap-2">
          <Users className="w-4 h-4 text-brand-accent" />
          <h3 className="font-display font-bold text-sm text-workspace-text uppercase tracking-wide">
            AI Engineering Team
          </h3>
        </div>
        <span className="text-[11px] font-mono text-workspace-muted">
          {agents.filter((a) => a.enabled).length} of {agents.length} Online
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
              className={`p-3 border transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                isSelected
                  ? "bg-workspace-card border-brand-accent shadow-sm"
                  : "bg-workspace-bg hover:bg-workspace-card/70 border-workspace-border"
              }`}
            >
              <div className="flex items-center gap-3">
                <div className="w-9 h-11 bg-workspace-card border border-workspace-border flex items-center justify-center p-0.5 shrink-0 overflow-hidden">
                  <AgentPixelAvatar role={agent.role} size={28} />
                </div>

                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-workspace-text">
                      {agent.display_name}
                    </span>
                    <StatusBadge status={agent.role} type="role" size="sm" />
                  </div>
                  <p className="text-[11px] text-workspace-muted font-mono mt-0.5">
                    {liveState?.stationName || "Station Assigned"}
                  </p>
                </div>
              </div>

              <div className="flex flex-col items-end gap-1">
                <StatusBadge status={status} type="agent" size="sm" />
                <span className="text-[10px] font-mono text-workspace-muted">
                  v{agent.persona_version}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

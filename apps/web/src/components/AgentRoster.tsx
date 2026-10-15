import React from "react";
import { MoreVertical } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { AgentPixelAvatar } from "./AgentPixelAvatar";

interface AgentRosterProps {
  theme?: "paper" | "dark";
}

export const AgentRoster: React.FC<AgentRosterProps> = ({ theme = "paper" }) => {
  const { agents } = useProjects();
  const { agentsState, selectedAgentId, selectAgent } = useOffice();

  const isPaper = theme === "paper";

  return (
    <div
      className={
        isPaper
          ? "border border-[#DDD9CF] bg-white rounded-2xl p-5 space-y-3 font-sans shadow-xs"
          : "border border-[#222738] bg-[#141722] rounded-xl p-5 space-y-3 font-sans"
      }
    >
      <div
        className={`flex items-center justify-between pb-2 border-b ${
          isPaper ? "border-[#DDD9CF]" : "border-[#222738]"
        }`}
      >
        <h3
          className={`font-bold text-sm ${
            isPaper ? "font-serif text-lg text-[#111310]" : "text-[#edebe6]"
          }`}
        >
          Agent Team
        </h3>
        <span
          className={`text-xs ${
            isPaper ? "font-mono text-[#8C887E]" : "text-[#8d93a5]"
          }`}
        >
          {agents.length} agents
        </span>
      </div>

      <div className="space-y-1">
        {agents.map((agent) => {
          const liveState = agentsState[agent.id];
          const isSelected = selectedAgentId === agent.id;
          const isWorking = liveState?.status === "ACTIVE";

          const description =
            agent.role === "MANAGER"
              ? "Planning and coordination"
              : agent.role === "PRODUCT_MANAGER"
              ? "Requirements and design"
              : agent.role === "ENGINEER"
              ? "Implementation"
              : "Code review and quality";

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
              className={`w-full p-2.5 rounded-xl text-left transition-colors flex items-center justify-between gap-3 ${
                isSelected
                  ? isPaper
                    ? "bg-[#EAE5D9] border border-[#111310] text-[#111310]"
                    : "bg-[#1c202e] border border-[#d2f832]/50 text-white"
                  : isPaper
                  ? "hover:bg-[#F5F1E8] text-[#111310]"
                  : "hover:bg-[#1a1e2b] text-[#edebe6]"
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <div
                  className={`w-8 h-8 rounded-lg flex items-center justify-center p-0.5 shrink-0 overflow-hidden ${
                    isPaper
                      ? "bg-[#F5F1E8] border border-[#DDD9CF]"
                      : "bg-[#0c0e14] border border-[#222738]"
                  }`}
                >
                  <AgentPixelAvatar role={agent.role} variant="face" size={24} />
                </div>

                <div className="truncate">
                  <div
                    className={`text-xs font-bold leading-tight truncate ${
                      isPaper ? "text-[#111310]" : "text-[#edebe6]"
                    }`}
                  >
                    {agent.display_name}
                  </div>
                  <div
                    className={`text-[11px] truncate ${
                      isPaper ? "text-[#6E6B63]" : "text-[#8d93a5]"
                    }`}
                  >
                    {description}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <div
                  className={`flex items-center gap-1.5 text-xs ${
                    isPaper ? "font-mono text-[#6E6B63]" : "text-[#8d93a5]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isWorking ? "bg-blue-500 animate-pulse" : "bg-emerald-500"
                    }`}
                  />
                  <span className="capitalize">{isWorking ? "Working" : "Idle"}</span>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    selectAgent(agent.id);
                  }}
                  className={`p-1 ${
                    isPaper
                      ? "text-[#8C887E] hover:text-[#111310]"
                      : "text-[#5a627a] hover:text-[#edebe6]"
                  }`}
                  aria-label="Agent options"
                >
                  <MoreVertical className="w-3.5 h-3.5" />
                </button>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};

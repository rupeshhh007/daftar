import React from "react";
import { X, Bot, MapPin, Zap, Clock } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { StatusBadge } from "./StatusBadge";

export const AgentDetailsPanel: React.FC = () => {
  const { selectedAgent, selectAgent } = useOffice();

  if (!selectedAgent) return null;

  const roleDescriptions: Record<string, string> = {
    MANAGER:
      "Responsible for mission intake, technical boundaries, architectural outlines, and workflow coordination.",
    PRODUCT_MANAGER:
      "Decomposes goals into verifiable user stories, task specifications, and acceptance criteria.",
    ENGINEER:
      "Executes tasks, generates pull requests, and runs tests. (Milestone 2 implementation agent).",
    REVIEWER:
      "Inspects code diffs, verifies acceptance criteria, and enforces quality gates. (Milestone 3 review agent).",
  };

  return (
    <div className="bg-graphite-900 border border-graphite-700 rounded-xl p-5 shadow-2xl shadow-black/60 w-full max-w-sm flex flex-col space-y-4 animate-in fade-in slide-in-from-right-4 duration-150">
      <div className="flex items-start justify-between pb-3 border-b border-graphite-750">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-graphite-800 border border-graphite-700 flex items-center justify-center text-accent-lime">
            <Bot className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-offwhite flex items-center gap-2">
              <span>{selectedAgent.displayName}</span>
            </h3>
            <div className="flex items-center gap-1.5 mt-0.5">
              <StatusBadge status={selectedAgent.role} type="role" size="sm" />
              <StatusBadge status={selectedAgent.status} type="agent" size="sm" />
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => selectAgent(null)}
          className="text-offwhite-subtle hover:text-offwhite p-1 rounded-md hover:bg-graphite-800 transition-colors"
          title="Close details"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <div className="space-y-3 text-xs">
        <div>
          <span className="text-[10px] font-mono text-offwhite-subtle uppercase tracking-wider block mb-1">
            Role Responsibilities
          </span>
          <p className="text-offwhite-muted font-sans leading-relaxed">
            {roleDescriptions[selectedAgent.role] || "Operational AI agent"}
          </p>
        </div>

        <div className="p-3 rounded-lg bg-graphite-850 border border-graphite-750/80 space-y-2 font-mono text-[11px]">
          <div className="flex items-center justify-between">
            <span className="text-offwhite-subtle flex items-center gap-1">
              <MapPin className="w-3 h-3 text-accent-lime" />
              Station:
            </span>
            <span className="text-offwhite-dim font-medium">
              {selectedAgent.stationName}
            </span>
          </div>

          <div className="flex items-center justify-between">
            <span className="text-offwhite-subtle flex items-center gap-1">
              <Zap className="w-3 h-3 text-amber-400" />
              Activity:
            </span>
            <span className="text-offwhite-dim font-medium">
              {selectedAgent.currentActivity
                ? selectedAgent.currentActivity.replace(/_/g, " ")
                : "Idle"}
            </span>
          </div>

          {selectedAgent.activeRunId && (
            <div className="flex items-center justify-between pt-1 border-t border-graphite-750/60">
              <span className="text-offwhite-subtle">Active Mission:</span>
              <span className="text-accent-lime truncate max-w-[140px]" title={selectedAgent.activeRunId}>
                {selectedAgent.activeRunId.slice(0, 8)}...
              </span>
            </div>
          )}
        </div>

        {selectedAgent.lastEvent && (
          <div>
            <span className="text-[10px] font-mono text-offwhite-subtle uppercase tracking-wider flex items-center gap-1 mb-1">
              <Clock className="w-3 h-3" />
              Last Verified Domain Event
            </span>
            <div className="p-2.5 rounded bg-graphite-950 border border-graphite-800 font-mono text-[10px] text-offwhite-muted leading-snug">
              <div className="flex items-center justify-between mb-1 text-offwhite-dim">
                <span>Seq #{selectedAgent.lastEvent.run_seq}</span>
                <span>{new Date(selectedAgent.lastEvent.occurred_at).toLocaleTimeString()}</span>
              </div>
              <div className="text-accent-lime">{selectedAgent.lastEvent.type}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};

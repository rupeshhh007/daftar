import { X } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { StatusBadge } from "./StatusBadge";

export const AgentDetailsPanel: React.FC = () => {
  const { selectedAgent, selectAgent, events } = useOffice();

  if (!selectedAgent) return null;

  const roleDescriptions: Record<string, string> = {
    MANAGER:
      "Directs mission scoping, architectural outlines, and coordinates autonomous agent execution.",
    PRODUCT_MANAGER:
      "Decomposes goals into verifiable user stories, task breakdowns, and acceptance criteria.",
    ENGINEER:
      "Implements features, writes code, and builds solutions. (Preserved as unactivated in Milestone 1).",
    REVIEWER:
      "Performs code review, inspects syntax diffs, and ensures quality gates. (Milestone 3 review agent).",
  };

  const agentEmoji =
    selectedAgent.role === "MANAGER"
      ? "👔"
      : selectedAgent.role === "PRODUCT_MANAGER"
      ? "📋"
      : selectedAgent.role === "ENGINEER"
      ? "💻"
      : "🔍";

  // Filter events related to this agent or run
  const agentEvents = events.filter(
    (e) => e.agent_id === selectedAgent.id || e.payload.role === selectedAgent.role
  );

  return (
    <div className="border border-workspace-border bg-workspace-surface p-5 shadow-neo-dark w-full max-w-sm flex flex-col space-y-4 animate-in fade-in slide-in-from-right-4 duration-150">
      {/* Inspector Header */}
      <div className="flex items-start justify-between pb-3 border-b border-workspace-border">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded bg-workspace-bg border border-workspace-border flex items-center justify-center text-xl select-none">
            {agentEmoji}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-display font-bold text-base text-workspace-text">
                {selectedAgent.displayName}
              </h3>
              <StatusBadge status={selectedAgent.status} type="agent" size="sm" />
            </div>
            <div className="text-[11px] font-mono text-workspace-muted mt-0.5">
              {selectedAgent.stationName}
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={() => selectAgent(null)}
          className="text-workspace-muted hover:text-white p-1 rounded hover:bg-workspace-card transition-colors"
          title="Close agent inspector"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Role Summary */}
      <div className="space-y-1">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted">
          Responsibilities
        </span>
        <p className="text-xs text-workspace-muted leading-relaxed">
          {roleDescriptions[selectedAgent.role] || "Autonomous engineering agent"}
        </p>
      </div>

      {/* Current Mission Block */}
      <div className="border border-workspace-border bg-workspace-bg p-3 space-y-1.5 font-mono text-xs">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted block">
          Current Mission
        </span>
        {selectedAgent.activeRunId ? (
          <div>
            <div className="text-brand-accent font-bold truncate">
              {selectedAgent.bubbleText || "Active Mission Assignment"}
            </div>
            <div className="text-[11px] text-workspace-muted mt-0.5">
              Run: {selectedAgent.activeRunId.slice(0, 8)}...
            </div>
          </div>
        ) : (
          <div className="text-workspace-muted">
            <div>No active mission</div>
            <div className="text-[11px] text-workspace-faint">Waiting for new tasks...</div>
          </div>
        )}
      </div>

      {/* Recent Activity List */}
      <div className="space-y-1.5 font-mono text-xs">
        <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted block">
          Recent Activity
        </span>
        {agentEvents.length > 0 ? (
          <div className="space-y-1 max-h-36 overflow-y-auto pr-1">
            {agentEvents.map((e) => (
              <div
                key={e.event_id || `${e.run_id}_${e.run_seq}`}
                className="flex items-center justify-between p-2 rounded bg-workspace-bg border border-workspace-border text-[11px]"
              >
                <span className="text-workspace-text truncate">{e.type}</span>
                <span className="text-[10px] text-workspace-muted shrink-0">
                  {new Date(e.occurred_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-2.5 rounded bg-workspace-bg border border-workspace-border text-[11px] text-workspace-muted flex items-center justify-between">
            <span>Ready for work</span>
            <span className="text-[10px] text-workspace-faint">Station idle</span>
          </div>
        )}
      </div>
    </div>
  );
};

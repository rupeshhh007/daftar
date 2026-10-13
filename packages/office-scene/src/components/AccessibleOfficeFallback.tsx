import React from "react";
import { OFFICE_ZONES } from "../adapter/OfficeEventAdapter";
import type { OfficeCanvasProps } from "../types";

export const AccessibleOfficeFallback: React.FC<OfficeCanvasProps> = ({
  agents,
  selectedAgentId,
  onSelectAgent,
  isApprovalPending,
}) => {
  return (
    <div
      role="region"
      aria-label="Accessible 2D Office Layout"
      className="w-full h-full p-6 bg-graphite-900 border border-graphite-700 rounded-xl overflow-y-auto font-sans"
    >
      <div className="flex items-center justify-between pb-4 border-b border-graphite-700">
        <div>
          <h2 className="text-lg font-semibold text-offwhite flex items-center gap-2">
            <span>Daftar Interactive Office</span>
            <span className="text-xs px-2 py-0.5 rounded bg-accent-lime/10 text-accent-lime font-mono">
              Accessible Mode
            </span>
          </h2>
          <p className="text-xs text-offwhite-muted mt-0.5">
            Structured top-down map of agent workstations and real-time operational status.
          </p>
        </div>
        {isApprovalPending && (
          <div className="px-3 py-1 bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-medium rounded-full animate-pulse">
            Approval Required at Presentation Podium
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-6">
        {Object.values(OFFICE_ZONES).map((zone) => {
          const agentsInZone = Object.values(agents).filter((agent) => {
            if (zone.id === "PLANNING_HUB" && agent.role === "MANAGER" && agent.status !== "WAITING_FOR_APPROVAL") return true;
            if (zone.id === "PM_LAB" && agent.role === "PRODUCT_MANAGER" && agent.status !== "WAITING_FOR_APPROVAL") return true;
            if (zone.id === "ENGINEERING_PIT" && agent.role === "ENGINEER") return true;
            if (zone.id === "REVIEW_CORNER" && agent.role === "REVIEWER") return true;
            if (zone.id === "APPROVAL_ZONE" && agent.status === "WAITING_FOR_APPROVAL") return true;
            return false;
          });

          return (
            <div
              key={zone.id}
              className="p-4 rounded-lg bg-graphite-850 border border-graphite-750 flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <span
                    className="text-xs font-mono font-semibold uppercase tracking-wider"
                    style={{ color: zone.accentColor }}
                  >
                    {zone.name}
                  </span>
                  <span className="text-[11px] text-offwhite-subtle">
                    {agentsInZone.length} agent{agentsInZone.length === 1 ? "" : "s"}
                  </span>
                </div>
                <p className="text-xs text-offwhite-muted mb-4">{zone.description}</p>
              </div>

              <div className="space-y-2 mt-2 pt-2 border-t border-graphite-750">
                {agentsInZone.length === 0 ? (
                  <p className="text-xs text-offwhite-subtle italic py-1">Area currently clear</p>
                ) : (
                  agentsInZone.map((agent) => {
                    const isSelected = selectedAgentId === agent.id;
                    return (
                      <button
                        key={agent.id}
                        type="button"
                        onClick={() => onSelectAgent?.(agent.id)}
                        className={`w-full text-left p-2.5 rounded-md transition-all border flex items-center justify-between ${
                          isSelected
                            ? "bg-accent-lime/10 border-accent-lime text-offwhite"
                            : "bg-graphite-800 hover:bg-graphite-750 border-graphite-700 text-offwhite-dim"
                        }`}
                      >
                        <div>
                          <div className="text-xs font-medium text-offwhite flex items-center gap-1.5">
                            <span>{agent.displayName}</span>
                            {!agent.enabled && (
                              <span className="text-[10px] text-offwhite-subtle font-mono">(Unactivated)</span>
                            )}
                          </div>
                          <div className="text-[11px] text-offwhite-muted font-mono mt-0.5">
                            {agent.currentActivity ? agent.currentActivity.replace(/_/g, " ") : agent.status}
                          </div>
                        </div>

                        <span
                          className={`text-[10px] px-2 py-0.5 rounded font-mono font-medium ${
                            agent.status === "ACTIVE"
                              ? "bg-sky-500/10 text-sky-400 border border-sky-500/20"
                              : agent.status === "WAITING_FOR_APPROVAL"
                              ? "bg-amber-500/10 text-amber-400 border border-amber-500/20"
                              : agent.status === "ERROR"
                              ? "bg-rose-500/10 text-rose-400 border border-rose-500/20"
                              : "bg-graphite-700 text-offwhite-subtle"
                          }`}
                        >
                          {agent.status}
                        </span>
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

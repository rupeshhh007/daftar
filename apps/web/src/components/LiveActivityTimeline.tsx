import React from "react";
import { Activity, Clock } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { StatusBadge } from "./StatusBadge";

export const LiveActivityTimeline: React.FC = () => {
  const { events } = useOffice();

  const sortedEvents = [...events].sort((a, b) => b.run_seq - a.run_seq);

  return (
    <div className="border border-workspace-border bg-workspace-surface p-5 space-y-4 flex flex-col">
      <div className="flex items-center justify-between pb-3 border-b border-workspace-border">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-brand-accent" />
          <h3 className="font-display font-bold text-sm text-workspace-text uppercase tracking-wide">
            Audit Activity Stream
          </h3>
        </div>
        <span className="text-[11px] font-mono text-workspace-muted">
          {events.length} Event{events.length === 1 ? "" : "s"} Persisted
        </span>
      </div>

      {sortedEvents.length === 0 ? (
        <div className="flex flex-col items-center justify-center p-8 text-center border border-dashed border-workspace-border">
          <Clock className="w-7 h-7 text-workspace-muted/40 mb-2 stroke-[1.5]" />
          <p className="text-xs text-workspace-text font-bold">No domain activity yet</p>
          <p className="text-[11px] text-workspace-muted max-w-[240px] mt-1 font-mono">
            Derived directly from backend audit events. Submit a mission to log agent traces.
          </p>
        </div>
      ) : (
        <div className="overflow-y-auto space-y-2 pr-1 max-h-[360px]">
          {sortedEvents.map((evt) => {
            const time = new Date(evt.occurred_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });

            return (
              <div
                key={evt.event_id || `${evt.run_id}_${evt.run_seq}`}
                className="p-3 bg-workspace-bg border border-workspace-border hover:border-workspace-border/80 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 bg-workspace-card text-brand-accent font-mono text-[10px] font-bold border border-workspace-border">
                      #{evt.run_seq}
                    </span>
                    <span className="text-xs font-mono font-medium text-workspace-text">
                      {evt.type}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-workspace-muted">{time}</span>
                </div>

                <div className="text-xs text-workspace-muted font-sans pl-1">
                  {evt.payload.message && <p>{evt.payload.message}</p>}
                  {evt.payload.activity && (
                    <p className="text-[11px] text-workspace-text/80">
                      Activity:{" "}
                      <span className="font-mono text-brand-accent">
                        {evt.payload.activity.replace(/_/g, " ")}
                      </span>
                    </p>
                  )}
                  {evt.payload.decision && (
                    <div className="mt-1">
                      <StatusBadge status={evt.payload.decision} type="decision" size="sm" />
                    </div>
                  )}
                  {evt.payload.state && (
                    <div className="mt-1">
                      <StatusBadge status={evt.payload.state} type="run" size="sm" />
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};

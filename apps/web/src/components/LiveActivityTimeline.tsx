import React from "react";
import { Activity, Clock } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { StatusBadge } from "./StatusBadge";

export const LiveActivityTimeline: React.FC = () => {
  const { events } = useOffice();

  const sortedEvents = [...events].sort((a, b) => b.run_seq - a.run_seq);

  return (
    <div className="bg-graphite-900 border border-graphite-750 rounded-xl p-5 shadow-sm flex flex-col h-full">
      <div className="flex items-center justify-between pb-3 mb-3 border-b border-graphite-750">
        <div className="flex items-center gap-2">
          <Activity className="w-4 h-4 text-accent-lime" />
          <h3 className="text-sm font-semibold text-offwhite">Domain Activity Stream</h3>
        </div>
        <span className="text-[11px] font-mono text-offwhite-subtle">
          {events.length} Event{events.length === 1 ? "" : "s"} Persisted
        </span>
      </div>

      {sortedEvents.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center p-8 text-center border border-dashed border-graphite-800 rounded-lg">
          <Clock className="w-8 h-8 text-offwhite-faint mb-2 stroke-[1.5]" />
          <p className="text-xs text-offwhite-muted font-medium">No live events yet</p>
          <p className="text-[11px] text-offwhite-subtle max-w-[240px] mt-1">
            Activity is strictly derived from backend database events. Submit a mission to begin.
          </p>
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto space-y-2.5 pr-1 max-h-[460px]">
          {sortedEvents.map((evt) => {
            const time = new Date(evt.occurred_at).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            });

            return (
              <div
                key={evt.event_id || `${evt.run_id}_${evt.run_seq}`}
                className="p-3 rounded-lg bg-graphite-850 border border-graphite-750/70 hover:border-graphite-700 transition-colors"
              >
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <div className="flex items-center gap-2">
                    <span className="px-1.5 py-0.5 rounded bg-graphite-750 text-accent-lime font-mono text-[10px] font-semibold">
                      #{evt.run_seq}
                    </span>
                    <span className="text-xs font-mono font-medium text-offwhite-dim">
                      {evt.type}
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-offwhite-subtle">{time}</span>
                </div>

                <div className="text-xs text-offwhite-muted font-sans pl-1">
                  {evt.payload.message && <p>{evt.payload.message}</p>}
                  {evt.payload.activity && (
                    <p className="text-[11px] text-offwhite-dim">
                      Activity:{" "}
                      <span className="font-mono text-accent-lime">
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

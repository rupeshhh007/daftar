import React, { useMemo, useState } from "react";
import { useOffice } from "../context/OfficeContext";
import { SearchField } from "./SearchField";
import { StatusBadge } from "./StatusBadge";

export const LiveActivityTimeline: React.FC<{
  showTitle?: boolean;
  searchable?: boolean;
}> = ({ showTitle = true, searchable = false }) => {
  const { events } = useOffice();
  const [query, setQuery] = useState("");
  const filtered = useMemo(
    () =>
      [...events]
        .sort((a, b) => b.run_seq - a.run_seq)
        .filter((event) =>
          `${event.type} ${event.payload.message || ""} ${event.payload.activity || ""}`
            .toLowerCase()
            .includes(query.toLowerCase()),
        ),
    [events, query],
  );
  return (
    <section className="activity-ledger" aria-label="Activity events">
      {showTitle && <h3>Activity</h3>}
      {searchable && (
        <SearchField
          label="Search activity"
          value={query}
          onChange={setQuery}
        />
      )}
      {!filtered.length ? (
        <p className="subsection-empty" role="status">
          {query ? "No matching events" : "No activity yet"}
        </p>
      ) : (
        <ol className="activity-records">
          {filtered.map((event) => (
            <li key={event.event_id || `${event.run_id}_${event.run_seq}`}>
              <span
                className="event-sequence"
                aria-label={`Event ${event.run_seq}`}
              >
                {String(event.run_seq).padStart(2, "0")}
              </span>
              <div className="event-record">
                <div className="event-title">
                  <span>{event.type.replace(/[._]/g, " ")}</span>
                  <time dateTime={event.occurred_at}>
                    {new Date(event.occurred_at).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}
                  </time>
                </div>
                {event.payload.message && <p>{event.payload.message}</p>}
                {event.payload.activity && !event.payload.message && (
                  <p>{event.payload.activity.replace(/_/g, " ")}</p>
                )}
                {event.payload.decision && (
                  <StatusBadge
                    status={event.payload.decision}
                    type="decision"
                    size="sm"
                  />
                )}
                {event.payload.state && (
                  <StatusBadge
                    status={event.payload.state}
                    type="run"
                    size="sm"
                  />
                )}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
};

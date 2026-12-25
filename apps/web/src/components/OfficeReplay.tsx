import { History, ChevronLeft, ChevronRight } from "lucide-react";
import { OfficeEventAdapter } from "@daftar/office-scene/adapter";
import type { EventEnvelope, AgentResponse } from "../types";
import "./review.css";

export function historyFor(events: EventEnvelope[], run?: string) {
  const ordered = events
    .filter((e) => e.run_id === run)
    .sort((a, b) => a.run_seq - b.run_seq);
  const history: EventEnvelope[] = [];
  for (const event of ordered) {
    if (event.run_seq > history.length + 1) break;
    if (event.run_seq === history.length + 1) history.push(event);
  }
  return { history, gap: (ordered.at(-1)?.run_seq ?? 0) > history.length };
}
export function replayAgents(agents: AgentResponse[], events: EventEnvelope[]) {
  const start = OfficeEventAdapter.reconcileFromSnapshot(
    agents.map((a) => ({
      ...a,
      status: a.enabled ? "IDLE" : "NOT_ACTIVATED",
      activity: null,
      active_run_id: null,
      provider_id: null,
      model: null,
      last_event: null,
    })),
  );
  return OfficeEventAdapter.reconcileEvents(start, events);
}
export function OfficeReplay({
  history,
  gap,
  seq,
  seek,
  exit,
  error,
}: {
  history: EventEnvelope[];
  gap: boolean;
  seq: number;
  seek: (n: number) => void;
  exit: () => void;
  error: string;
}) {
  const current = history[seq - 1];
  const milestones = history.filter((e) =>
    /^(approval\.|plan\.|build\.ready|verification\.completed|run\.failed|publication\.)/.test(
      e.type,
    ),
  );
  const label = (e: EventEnvelope) =>
    [
      e.payload.role?.replaceAll("_", " ").toLowerCase(),
      e.type.replace(/[._]/g, " "),
    ]
      .filter(Boolean)
      .join(" · ");

  return (
    <section className="office-replay" aria-label="Mission replay">
      {gap && (
        <p role="alert">
          History is incomplete. Replay stops at the first gap.
        </p>
      )}
      {!current ? (
        <button onClick={() => seek(history.length)} disabled={!history.length}>
          <History size={16} />
          Replay mission · {history.length}
        </button>
      ) : (
        <>
          <div>
            <strong>
              Replay · {seq} / {history.length}
            </strong>
            <button onClick={exit}>Return to live</button>
          </div>
          <div>
            <button
              aria-label="Previous event"
              disabled={seq <= 1}
              onClick={() => seek(seq - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <input
              type="range"
              aria-label="Replay event"
              min={1}
              max={history.length}
              value={seq}
              onChange={(e) => seek(Number(e.target.value))}
            />
            <button
              aria-label="Next event"
              disabled={seq === history.length}
              onClick={() => seek(seq + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          {milestones.length > 0 && (
            <select
              aria-label="Jump to milestone"
              value={milestones.includes(current) ? seq : ""}
              onChange={(e) => seek(Number(e.target.value))}
            >
              <option value="" disabled>
                Jump to milestone
              </option>
              {milestones.map((e) => (
                <option value={e.run_seq} key={e.run_seq}>
                  #{e.run_seq} · {label(e)} {e.payload.decision}
                </option>
              ))}
            </select>
          )}
          <output aria-live="polite">
            {new Date(current.occurred_at).toLocaleTimeString()} ·{" "}
            {label(current)}
            <br />
            {current.payload.message ||
              current.payload.decision ||
              current.payload.activity ||
              current.payload.state}
          </output>
          {error && <p role="status">{error}</p>}
        </>
      )}
    </section>
  );
}

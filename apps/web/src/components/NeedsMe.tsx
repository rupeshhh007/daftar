import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, Inbox, RefreshCw } from "lucide-react";
import type { components } from "@daftar/contracts";
import { teamRequest } from "../api/teamClient";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import "./review.css";

type Action = components["schemas"]["ReviewAction"];
export function NeedsMe({
  project,
  compact = false,
  revision,
}: {
  project: string;
  compact?: boolean;
  revision?: string;
}) {
  const auth = useAuth();
  const [items, setItems] = useState<Action[] | null>(null);
  const [error, setError] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let alive = true,
      pending = false;
    async function load() {
      if (pending || document.hidden) return;
      pending = true;
      try {
        const rows = auth?.enabled
          ? await teamRequest<Action[]>("/projects/" + project + "/needs-me")
          : (await api.listRuns(project)).items
              .filter((r) => r.state === "AWAITING_APPROVAL")
              .map((r): Action => ({
                run_id: r.id,
                title: r.title || r.request_text,
                action: "plan",
                remaining: 0,
              }));
        if (alive) {
          setItems(rows);
          setError(false);
        }
      } catch {
        if (alive) setError(true);
      } finally {
        pending = false;
      }
    }
    const initial = setTimeout(load, revision ? 300 : 0);
    const timer = setInterval(load, 30000);
    window.addEventListener("focus", load);
    return () => {
      alive = false;
      clearTimeout(initial);
      clearInterval(timer);
      window.removeEventListener("focus", load);
    };
  }, [project, auth?.enabled, auth?.workspace?.id, retry, revision]);
  return (
    <details className="needs-me" open={!compact && !!items?.length}>
      <summary>
        <Inbox size={17} /> Needs me{" "}
        <b>{error ? "!" : (items?.length ?? "…")}</b>
      </summary>
      {error ? (
        <button onClick={() => setRetry((n) => n + 1)}>
          <RefreshCw size={14} /> Inbox unavailable · Retry
        </button>
      ) : !items ? (
        <p role="status">Checking decisions…</p>
      ) : !items.length ? (
        <p>No decisions waiting.</p>
      ) : (
        items.map((row) => {
          const query = new URLSearchParams();
          if (row.task_id) {
            query.set("task", row.task_id);
            query.set("criterion", String(row.criterion));
          }
          if (row.build_id) query.set("build", row.build_id);
          const labels = {
            plan: "Review plan",
            criteria: row.remaining + " pending · Review criteria",
            publication: "Review draft PR",
            input: "Inspect requested input",
          };
          return (
            <Link
              key={row.run_id}
              to={{
                pathname:
                  "/app/projects/" + project + "/missions/" + row.run_id,
                search: query.toString(),
                hash:
                  row.action === "criteria" || row.action === "publication"
                    ? "#review"
                    : "",
              }}
            >
              <span>
                {row.title}
                <small>{labels[row.action]}</small>
              </span>
              <ArrowUpRight size={17} />
            </Link>
          );
        })
      )}
    </details>
  );
}

import { useEffect, useState } from "react";
import { api } from "../api/client";
import type { RunResponse } from "../types";
import { StudioSelect } from "./StudioSelect";

export function OfficeMissionPicker({ projectId, current, pinned, connected, connecting = false, onSelect }: {
  projectId: string; current: RunResponse | null; pinned: boolean; connected: boolean;
  onSelect: (id: string | null) => void;
  connecting?: boolean;
}) {
  const [loaded, setLoaded] = useState<{ project: string; items: RunResponse[] } | null>(null);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!connected) return;
    let alive = true;
    setError(false);
    void api.listRuns(projectId).then(value => {
      if (alive) setLoaded({ project: projectId, items: value.items });
    }).catch(() => { if (alive) setError(true); });
    const refresh = () => setReload(value => value + 1);
    window.addEventListener("focus", refresh);
    return () => { alive = false; window.removeEventListener("focus", refresh); };
  }, [projectId, connected, current?.id, reload]);
  const runs = loaded?.project === projectId ? loaded.items : [];
  const selected = current?.project_id === projectId ? current : null;
  const choices = selected && !runs.some(run => run.id === selected.id) ? [selected, ...runs] : runs;
  return <div className="office-mission-picker">
    <StudioSelect aria-label="Office mission" value={selected?.id || ""} disabled={!connected || choices.length === 0}
      onValueChange={id => onSelect(id)}>
      {!selected && <option value="">{connecting ? "Connecting…" : !connected ? "Offline" : !error && loaded?.project !== projectId ? "Loading missions…" : "Choose mission"}</option>}
      {choices.map(run => <option key={run.id} value={run.id}>{run.title || run.request_text.split("\n").find(line => line.trim())?.replace(/^#+\s*/, "").slice(0, 100) || "Mission"}</option>)}
    </StudioSelect>
    {pinned && <button className="studio-button" disabled={!connected} onClick={() => onSelect(null)}>Follow active work</button>}
    {error && <p role="alert">Couldn’t load missions <button className="studio-button" disabled={!connected} onClick={() => setReload(value => value + 1)}>Retry</button></p>}
  </div>;
}

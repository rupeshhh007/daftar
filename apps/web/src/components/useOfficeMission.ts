import { useEffect } from "react";

// Explicit mission links stay pinned; an unpinned Office follows real worker work
// and mission switches made in another window.
export function useOfficeMission(
  projectId: string | undefined,
  urlRunId: string | null,
  liveRunId: string | null,
  selectRun: (id: string | null) => void,
) {
  useEffect(() => {
    if (!projectId) return;
    const key = `daftar_active_run_${projectId}`;
    let stored: string | null = null;
    try {
      stored = window.localStorage.getItem(key);
      if (!urlRunId && liveRunId) window.localStorage.setItem(key, liveRunId);
    } catch { /* A live mission still works when browser storage is unavailable. */ }
    const next = urlRunId || liveRunId || stored;
    if (next) selectRun(next);
    const changed = (event: StorageEvent) => {
      if (!urlRunId && event.key === key && event.newValue) selectRun(event.newValue);
    };
    window.addEventListener("storage", changed);
    return () => window.removeEventListener("storage", changed);
  }, [projectId, urlRunId, liveRunId, selectRun]);
}

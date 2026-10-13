import React, { useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Info,
  Activity,
} from "lucide-react";
import { OfficeCanvas } from "@daftar/office-scene";
import { AgentDetailsPanel } from "../components/AgentDetailsPanel";
import { EventConnectionStatus } from "../components/EventConnectionStatus";
import { LiveActivityTimeline } from "../components/LiveActivityTimeline";
import { OfficeLegend } from "../components/OfficeLegend";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";

export const DedicatedOfficePage: React.FC = () => {
  const { projectId } = useParams<{ projectId: string }>();
  const [searchParams] = useSearchParams();
  const isPopup = searchParams.get("window") === "true" || searchParams.get("popup") === "true";

  const { currentProject, isBackendAvailable, previewMode, enablePreviewMode, disablePreviewMode } = useProjects();
  const {
    agentsState,
    selectedAgentId,
    selectAgent,
    reducedMotion,
    isApprovalPending,
    connectionStatus,
  } = useOffice();

  const [showLegend, setShowLegend] = useState(false);
  const [showTimeline, setShowTimeline] = useState(false);

  React.useEffect(() => {
    if (searchParams.get("preview") === "true" && !previewMode) {
      enablePreviewMode();
    }
  }, [searchParams, previewMode, enablePreviewMode]);

  const onlineAgentCount = Object.values(agentsState).filter(
    (a) => a.status !== "NOT_ACTIVATED"
  ).length;

  const openOfficeInNewWindow = () => {
    const id = projectId || currentProject?.id || "default";
    const url = `/app/projects/${id}/office?window=true`;
    const popup = window.open(
      url,
      `daftar_office_${id}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank");
    }
  };

  return (
    <div className="relative w-full h-screen min-h-screen flex flex-col bg-workspace-bg overflow-hidden font-sans select-none">
      {/* Sample Preview Mode Banner */}
      {previewMode && (
        <div className="bg-amber-400 text-brand-ink text-xs font-mono font-bold py-1.5 px-4 text-center border-b-2 border-brand-ink flex items-center justify-center gap-3 shrink-0 z-40">
          <span>SAMPLE PREVIEW — NOT LIVE EXECUTION (DETERMINISTIC AGENT ROSTER)</span>
          <button
            type="button"
            onClick={disablePreviewMode}
            className="underline hover:text-black font-semibold text-[11px]"
          >
            [Exit Preview / Return to Live State]
          </button>
        </div>
      )}

      {/* Top HUD Control Bar */}
      <header className="h-14 border-b border-workspace-border bg-workspace-surface/95 backdrop-blur-md px-5 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center gap-4">
          {!isPopup && (
            <Link
              to={`/app/projects/${projectId || currentProject?.id}`}
              className="p-1.5 rounded bg-workspace-card hover:bg-workspace-hover text-workspace-text border border-workspace-border text-xs flex items-center gap-1.5 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="font-bold text-xs">Dashboard</span>
            </Link>
          )}

          <div className="flex items-center gap-2.5">
            <span className="font-display text-lg font-black text-white tracking-tight">
              daftar<span className="text-brand-accent">.</span>live
            </span>
            <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-800 flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
              <span>Live Office</span>
            </span>
          </div>
        </div>

        {/* Right HUD Controls */}
        <div className="flex items-center gap-3">
          <EventConnectionStatus status={connectionStatus} />

          <div className="hidden sm:flex items-center gap-2 px-2.5 py-1 rounded bg-workspace-bg border border-workspace-border text-xs font-mono text-workspace-muted">
            <span
              className={`w-2 h-2 rounded-full ${
                previewMode
                  ? "bg-amber-400"
                  : onlineAgentCount > 0
                  ? "bg-emerald-400"
                  : "bg-zinc-600"
              }`}
            />
            <span>
              {previewMode
                ? "4 sample agents"
                : onlineAgentCount > 0
                ? `${onlineAgentCount} agents online`
                : "0 agents connected"}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setShowLegend((prev) => !prev)}
            className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors flex items-center gap-1.5 ${
              showLegend
                ? "bg-brand-accent text-brand-ink border-brand-accent"
                : "bg-workspace-card text-workspace-muted hover:text-white border-workspace-border"
            }`}
          >
            <Info className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Legend</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTimeline((prev) => !prev)}
            className={`px-2.5 py-1 rounded text-xs font-mono border transition-colors flex items-center gap-1.5 ${
              showTimeline
                ? "bg-brand-accent text-brand-ink border-brand-accent"
                : "bg-workspace-card text-workspace-muted hover:text-white border-workspace-border"
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Stream</span>
          </button>

          {!isPopup && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="btn-neo bg-brand-accent text-brand-ink text-xs px-3 py-1 uppercase font-bold tracking-wider flex items-center gap-1.5"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Popout</span>
            </button>
          )}
        </div>
      </header>

      {/* Main PixiJS 2D Canvas Surface */}
      <div className="relative flex-1 w-full h-full overflow-hidden bg-[#090d16]">
        {/* Offline notice when backend is disconnected and not in preview mode */}
        {!previewMode && (!isBackendAvailable || Object.keys(agentsState).length === 0) && (
          <div className="absolute top-6 left-1/2 -translate-x-1/2 z-20 bg-workspace-surface/95 border-2 border-brand-ink p-4 rounded shadow-neo max-w-sm text-center backdrop-blur-md">
            <div className="text-[11px] font-mono uppercase tracking-wider text-amber-400 font-bold mb-1">
              OFFLINE — NO CONNECTED AGENTS
            </div>
            <p className="text-xs text-workspace-muted mb-3 font-sans">
              Local backend is offline on :8000. The office is quiet and truthfully renders zero active agents.
            </p>
            <button
              type="button"
              onClick={enablePreviewMode}
              className="btn-neo bg-brand-accent text-brand-ink text-xs px-3 py-1.5 font-bold uppercase tracking-wider mx-auto block"
            >
              Open Sample Preview (4 Agents)
            </button>
          </div>
        )}

        <OfficeCanvas
          agents={agentsState}
          selectedAgentId={selectedAgentId}
          onSelectAgent={selectAgent}
          reducedMotion={reducedMotion}
          isApprovalPending={isApprovalPending}
          className="w-full h-full"
        />

        {/* Right Slide-out Agent Inspector Drawer */}
        {selectedAgentId && (
          <div className="absolute top-4 right-4 z-20 max-w-sm w-full">
            <AgentDetailsPanel />
          </div>
        )}

        {/* Floating Zone Legend (Left-Bottom) */}
        {showLegend && (
          <div className="absolute bottom-16 left-4 z-20 max-w-xs w-full">
            <OfficeLegend />
          </div>
        )}

        {/* Floating Mini Activity Timeline (Right-Bottom) */}
        {showTimeline && (
          <div className="absolute bottom-16 right-4 z-20 w-80 max-h-[380px] shadow-2xl">
            <LiveActivityTimeline />
          </div>
        )}
      </div>

      {/* Bottom HUD Status Bar */}
      <footer className="h-10 border-t border-workspace-border bg-workspace-surface/90 px-4 flex items-center justify-between text-xs font-mono text-workspace-muted z-20 shrink-0">
        <div className="flex items-center gap-4">
          <div className="flex items-center gap-1.5">
            <span
              className={`w-2 h-2 rounded-full ${
                previewMode
                  ? "bg-amber-400"
                  : onlineAgentCount > 0
                  ? "bg-emerald-400"
                  : "bg-zinc-600"
              }`}
            />
            <span>
              {previewMode
                ? "4 sample preview agents"
                : onlineAgentCount > 0
                ? `${onlineAgentCount} agents online`
                : "0 agents connected"}
            </span>
          </div>

          <div className="hidden sm:flex items-center gap-1.5">
            <span className="text-workspace-faint">•</span>
            <span>
              {previewMode
                ? "SAMPLE PREVIEW — NOT LIVE EXECUTION"
                : isBackendAvailable
                ? "Connected to local backend"
                : "Offline mode"}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-3 text-[11px] text-workspace-faint">
          <span className="hidden md:inline">Click agent to inspect</span>
          <span className="hidden md:inline">•</span>
          <span>Drag to pan</span>
          <span>•</span>
          <span>Scroll to zoom</span>
        </div>
      </footer>
    </div>
  );
};

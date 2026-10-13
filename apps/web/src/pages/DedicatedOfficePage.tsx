import React, { useState } from "react";
import { useParams, Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  Activity,
  Info,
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

  const { currentProject } = useProjects();
  const {
    agentsState,
    selectedAgentId,
    selectAgent,
    reducedMotion,
    isApprovalPending,
    connectionStatus,
  } = useOffice();

  const [showLegend, setShowLegend] = useState(true);
  const [showTimeline, setShowTimeline] = useState(false);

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
    <div className="relative w-full h-screen min-h-screen flex flex-col bg-graphite-950 overflow-hidden font-sans select-none">
      {/* Top Floating Control Bar */}
      <header className="h-12 border-b border-graphite-800 bg-graphite-900/90 backdrop-blur-md px-4 flex items-center justify-between z-30 shrink-0">
        <div className="flex items-center gap-3">
          {!isPopup && (
            <Link
              to={`/app/projects/${projectId || currentProject?.id}`}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-graphite-850 hover:bg-graphite-800 text-offwhite-dim hover:text-offwhite text-xs font-medium border border-graphite-750 transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Dashboard</span>
            </Link>
          )}

          <div className="flex items-center gap-2">
            <span className="font-mono text-xs font-semibold text-offwhite">
              {currentProject?.name || "Daftar Live"}
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-accent-lime/10 text-accent-lime border border-accent-lime/20">
              Interactive 2D Office
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <EventConnectionStatus status={connectionStatus} />

          <button
            type="button"
            onClick={() => setShowLegend((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors flex items-center gap-1 ${
              showLegend
                ? "bg-accent-lime/10 text-accent-lime border-accent-lime/30"
                : "bg-graphite-850 text-offwhite-dim hover:text-offwhite border-graphite-750"
            }`}
            title="Toggle Zone Legend"
          >
            <Info className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Legend</span>
          </button>

          <button
            type="button"
            onClick={() => setShowTimeline((prev) => !prev)}
            className={`px-2.5 py-1 rounded-md text-xs font-mono border transition-colors flex items-center gap-1 ${
              showTimeline
                ? "bg-accent-lime/10 text-accent-lime border-accent-lime/30"
                : "bg-graphite-850 text-offwhite-dim hover:text-offwhite border-graphite-750"
            }`}
            title="Toggle Mini Timeline"
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Activity</span>
          </button>

          {!isPopup && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-2.5 py-1 rounded-md bg-graphite-850 hover:bg-graphite-800 text-offwhite-dim hover:text-offwhite text-xs font-mono border border-graphite-750 transition-colors flex items-center gap-1"
              title="Pop out into separate browser window"
            >
              <ExternalLink className="w-3.5 h-3.5 text-accent-lime" />
              <span className="hidden sm:inline">Popout</span>
            </button>
          )}
        </div>
      </header>

      {/* Main PixiJS 2D Canvas Surface */}
      <div className="relative flex-1 w-full h-full overflow-hidden bg-graphite-950">
        <OfficeCanvas
          agents={agentsState}
          selectedAgentId={selectedAgentId}
          onSelectAgent={selectAgent}
          reducedMotion={reducedMotion}
          isApprovalPending={isApprovalPending}
          className="w-full h-full"
        />

        {/* Floating Agent Details Panel (Top-Right) */}
        {selectedAgentId && (
          <div className="absolute top-4 right-4 z-20 max-w-sm w-full">
            <AgentDetailsPanel />
          </div>
        )}

        {/* Floating Zone Legend (Bottom-Left) */}
        {showLegend && (
          <div className="absolute bottom-4 left-4 z-20 max-w-xs w-full">
            <OfficeLegend />
          </div>
        )}

        {/* Floating Mini Activity Timeline (Bottom-Right) */}
        {showTimeline && (
          <div className="absolute bottom-16 right-4 z-20 w-80 max-h-[360px] shadow-2xl">
            <LiveActivityTimeline />
          </div>
        )}
      </div>
    </div>
  );
};

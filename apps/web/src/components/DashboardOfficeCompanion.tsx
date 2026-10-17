import React from "react";
import { Link } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { IsometricOfficeIllustration } from "./IsometricOfficeIllustration";
import { useProjects } from "../context/ProjectContext";
import { useOffice } from "../context/OfficeContext";

interface DashboardOfficeCompanionProps {
  projectId: string;
  theme?: "paper" | "dark";
}

export const DashboardOfficeCompanion: React.FC<DashboardOfficeCompanionProps> = ({
  projectId,
  theme = "paper",
}) => {
  const { previewMode, isBackendAvailable, agents } = useProjects();
  const { connectionStatus, agentsState } = useOffice();

  const isConnected = isBackendAvailable && connectionStatus === "connected";
  const activeAgentCount = Object.values(agentsState).filter((a) => a.status === "ACTIVE").length;

  const isPaper = theme === "paper";

  const statusTitle = previewMode
    ? "Office Companion (Sample Preview)"
    : isConnected
    ? "Live Office Companion"
    : "Office Companion (Illustrative)";

  const dotColor = previewMode
    ? "bg-amber-400"
    : isConnected && activeAgentCount > 0
    ? "bg-emerald-400 animate-pulse"
    : isConnected
    ? "bg-emerald-500/70"
    : "bg-zinc-500";

  const statusFooter = previewMode
    ? "4 agents sample roster"
    : isConnected && activeAgentCount > 0
    ? `${activeAgentCount} agent${activeAgentCount === 1 ? "" : "s"} active`
    : isConnected
    ? `${agents.length} agents on standby`
    : "Offline • Launch Live Window";

  const openOfficeInNewWindow = () => {
    const url = previewMode
      ? `/app/projects/${projectId}/office?window=true&preview=true`
      : `/app/projects/${projectId}/office?window=true`;
    const popup = window.open(
      url,
      `daftar_office_${projectId}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      window.open(url, "_blank");
    }
  };

  return (
    <div
      className={`rounded-2xl p-4 space-y-3 font-sans relative group overflow-hidden ${
        isPaper
          ? "border border-[#DDD9CF] bg-white shadow-xs"
          : "border border-[#222738] bg-[#141722]"
      }`}
    >
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <span className={`w-2 h-2 rounded-full ${dotColor}`} />
          <span
            className={`text-xs font-bold ${
              isPaper ? "text-[#111310]" : "text-[#edebe6]"
            }`}
          >
            {statusTitle}
          </span>
        </div>
        <button
          type="button"
          onClick={openOfficeInNewWindow}
          className={`transition-colors p-1 ${
            isPaper
              ? "text-[#8C887E] hover:text-[#111310]"
              : "text-[#8d93a5] hover:text-[#d2f832]"
          }`}
          title="Open in new window"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Embedded Pixel Scene */}
      <div
        className={`relative rounded-xl overflow-hidden border ${
          isPaper ? "border-[#DDD9CF]" : "border-[#222738]"
        }`}
      >
        <IsometricOfficeIllustration
          onExploreOffice={openOfficeInNewWindow}
          className="w-full"
        />
      </div>

      <div
        className={`flex items-center justify-between text-[11px] font-mono px-1 ${
          isPaper ? "text-[#6E6B63]" : "text-[#8d93a5]"
        }`}
      >
        <span className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-[#2BB864] shrink-0" />
          <span>{statusFooter}</span>
        </span>
        <Link
          to={
            previewMode
              ? `/app/projects/${projectId}/office?preview=true`
              : `/app/projects/${projectId}/office`
          }
          className={`font-bold hover:underline ${
            isPaper ? "text-[#111310]" : "text-[#d2f832]"
          }`}
        >
          Full Screen ↗
        </Link>
      </div>
    </div>
  );
};

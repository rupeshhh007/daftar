import React from "react";
import { Link } from "react-router-dom";
import { ExternalLink, Sparkles } from "lucide-react";
import { IsometricOfficeIllustration } from "./IsometricOfficeIllustration";

interface DashboardOfficeCompanionProps {
  projectId: string;
}

export const DashboardOfficeCompanion: React.FC<DashboardOfficeCompanionProps> = ({
  projectId,
}) => {
  const openOfficeInNewWindow = () => {
    const url = `/app/projects/${projectId}/office?window=true`;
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
    <div className="border border-[#222738] bg-[#141722] rounded-xl p-3 space-y-2 font-sans relative group overflow-hidden">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
          <span className="text-xs font-bold text-[#edebe6]">Live Office Companion</span>
        </div>
        <button
          type="button"
          onClick={openOfficeInNewWindow}
          className="text-[#8d93a5] hover:text-[#d2f832] transition-colors p-1"
          title="Open in new window"
        >
          <ExternalLink className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Embedded Pixel Scene */}
      <div className="relative rounded-lg overflow-hidden border border-[#222738]">
        <IsometricOfficeIllustration
          onExploreOffice={openOfficeInNewWindow}
          className="w-full"
        />
      </div>

      <div className="flex items-center justify-between text-[11px] font-mono text-[#8d93a5] px-1">
        <span className="flex items-center gap-1">
          <Sparkles className="w-3 h-3 text-[#d2f832]" />
          <span>4 agents collaborating</span>
        </span>
        <Link
          to={`/app/projects/${projectId}/office`}
          className="text-[#d2f832] hover:underline font-bold"
        >
          Full Screen ↗
        </Link>
      </div>
    </div>
  );
};

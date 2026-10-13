import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  Building2,
  ExternalLink,
} from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";

export const ProjectSidebar: React.FC = () => {
  const location = useLocation();
  const { currentProject, isBackendAvailable } = useProjects();
  const { reducedMotion, toggleReducedMotion } = useOffice();

  const projectId = currentProject?.id || "default";

  const isOverview =
    location.pathname === `/app/projects/${projectId}` ||
    location.pathname === `/app/projects/${projectId}/`;
  const isOffice = location.pathname.includes("/office");

  const openOfficeInNewWindow = () => {
    const url = `/app/projects/${projectId}/office?window=true`;
    const popup = window.open(
      url,
      `daftar_office_${projectId}`,
      "width=1280,height=820,resizable=yes,scrollbars=no,status=no"
    );
    if (!popup || popup.closed || typeof popup.closed === "undefined") {
      // Fallback if popup blocked: open in new tab
      window.open(url, "_blank");
    }
  };

  return (
    <aside className="w-60 bg-graphite-900 border-r border-graphite-750 flex flex-col justify-between shrink-0 font-sans">
      <div className="p-4 space-y-6">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-offwhite-subtle block px-2.5 mb-2">
            Workspace Surfaces
          </span>
          <nav className="space-y-1">
            <Link
              to={`/app/projects/${projectId}`}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                isOverview
                  ? "bg-accent-lime/10 text-accent-lime border border-accent-lime/20"
                  : "text-offwhite-dim hover:bg-graphite-850 hover:text-offwhite border border-transparent"
              }`}
            >
              <LayoutDashboard className="w-4 h-4 shrink-0" />
              <span>Project Dashboard</span>
            </Link>

            <Link
              to={`/app/projects/${projectId}/office`}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors ${
                isOffice
                  ? "bg-accent-lime/10 text-accent-lime border border-accent-lime/20"
                  : "text-offwhite-dim hover:bg-graphite-850 hover:text-offwhite border border-transparent"
              }`}
            >
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Living Pixel Office</span>
            </Link>
          </nav>
        </div>

        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-offwhite-subtle block px-2.5 mb-2">
            Dual-Surface Actions
          </span>
          <button
            type="button"
            onClick={openOfficeInNewWindow}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium text-offwhite bg-graphite-850 hover:bg-graphite-800 border border-graphite-750 transition-colors group text-left"
            title="Open Daftar Live in a dedicated browser window (Two first-class surfaces)"
          >
            <div className="flex items-center gap-2">
              <ExternalLink className="w-3.5 h-3.5 text-accent-lime group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              <span>Office in New Window</span>
            </div>
            <span className="text-[10px] font-mono text-offwhite-faint">Popout</span>
          </button>
        </div>
      </div>

      <div className="p-4 border-t border-graphite-750/80 space-y-3">
        <div className="flex items-center justify-between text-xs text-offwhite-muted">
          <span className="text-[11px] font-mono text-offwhite-subtle">Reduced Motion</span>
          <button
            type="button"
            role="switch"
            aria-checked={reducedMotion}
            onClick={toggleReducedMotion}
            className={`w-8 h-4 rounded-full transition-colors relative ${
              reducedMotion ? "bg-accent-lime" : "bg-graphite-750"
            }`}
          >
            <span
              className={`block w-3 h-3 rounded-full bg-graphite-950 transition-transform ${
                reducedMotion ? "translate-x-4" : "translate-x-0.5"
              }`}
            />
          </button>
        </div>

        <div className="pt-2 border-t border-graphite-750/60 flex items-center justify-between text-[10px] font-mono text-offwhite-subtle">
          <span className="flex items-center gap-1.5">
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                isBackendAvailable ? "bg-emerald-400" : "bg-purple-400"
              }`}
            />
            <span>{isBackendAvailable ? "Backend Live" : "Contract Fixture"}</span>
          </span>
          <span>v0.1.0</span>
        </div>
      </div>
    </aside>
  );
};

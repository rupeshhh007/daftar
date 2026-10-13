import React from "react";
import { Link, useLocation } from "react-router-dom";
import { ExternalLink } from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { EventConnectionStatus } from "./EventConnectionStatus";
import { FixturePreviewBanner } from "./FixturePreviewBanner";
import { ProjectSidebar } from "./ProjectSidebar";

export interface AppShellProps {
  children: React.ReactNode;
  hideSidebar?: boolean;
}

export const AppShell: React.FC<AppShellProps> = ({ children, hideSidebar = false }) => {
  const location = useLocation();
  const { currentProject } = useProjects();
  const { connectionStatus } = useOffice();

  const isDedicatedOffice = location.pathname.includes("/office");
  const projectId = currentProject?.id || "default";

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
    <div className="min-h-screen bg-graphite-950 text-offwhite flex flex-col font-sans selection:bg-accent-lime/20 selection:text-accent-lime">
      <FixturePreviewBanner />

      {/* Top Navbar */}
      <header className="h-14 border-b border-graphite-750 bg-graphite-900/90 backdrop-blur-md px-5 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-6">
          <Link to="/" className="flex items-center gap-2 group">
            <span className="font-mono text-base font-bold tracking-tight text-offwhite group-hover:text-offwhite-dim transition-colors">
              daftar<span className="text-accent-lime font-bold">.</span>
            </span>
            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-graphite-800 text-offwhite-subtle border border-graphite-750">
              दफ़्तर
            </span>
          </Link>

          <div className="h-4 w-px bg-graphite-750" />

          <nav className="flex items-center gap-1 text-xs">
            <Link
              to="/app"
              className="px-2.5 py-1 rounded-md text-offwhite-dim hover:text-offwhite hover:bg-graphite-850 transition-colors"
            >
              Projects
            </Link>
            {currentProject && (
              <>
                <span className="text-offwhite-subtle">/</span>
                <Link
                  to={`/app/projects/${currentProject.id}`}
                  className="px-2.5 py-1 rounded-md text-offwhite hover:bg-graphite-850 transition-colors font-medium truncate max-w-[180px]"
                >
                  {currentProject.name}
                </Link>
              </>
            )}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <EventConnectionStatus status={connectionStatus} />

          {!isDedicatedOffice && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-3 py-1.5 rounded-lg bg-graphite-850 hover:bg-graphite-800 text-offwhite-dim hover:text-offwhite border border-graphite-750 text-xs font-medium flex items-center gap-1.5 transition-colors group"
            >
              <ExternalLink className="w-3.5 h-3.5 text-accent-lime group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
              <span className="hidden sm:inline">Open Living Office</span>
            </button>
          )}
        </div>
      </header>

      {/* Main Surface Layout */}
      <div className="flex-1 flex overflow-hidden">
        {!hideSidebar && <ProjectSidebar />}
        <main className="flex-1 overflow-y-auto bg-graphite-950 flex flex-col">{children}</main>
      </div>
    </div>
  );
};

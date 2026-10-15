import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Building2, Plus, Menu, X } from "lucide-react";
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
  const { currentProject, previewMode } = useProjects();
  const { connectionStatus } = useOffice();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const isDedicatedOffice = location.pathname.includes("/office");
  const projectId = currentProject?.id || "10000000-0000-4000-8000-000000000001";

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
    <div className="min-h-screen bg-workspace-bg text-workspace-text flex flex-col font-sans selection:bg-brand-accent selection:text-brand-ink">
      <FixturePreviewBanner />

      {/* Top Application Bar */}
      <header className="h-14 border-b border-workspace-border bg-workspace-surface px-4 sm:px-5 flex items-center justify-between shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden p-1.5 rounded text-workspace-muted hover:text-white hover:bg-workspace-card shrink-0"
            aria-label="Toggle navigation menu"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          {/* Breadcrumb navigation */}
          <div className="flex items-center gap-1.5 sm:gap-2 text-xs font-mono min-w-0">
            <span className="text-workspace-muted hidden xs:inline">Project</span>
            <span className="text-workspace-faint hidden xs:inline">/</span>
            <span className="font-bold text-workspace-text truncate max-w-[140px] sm:max-w-[200px]">
              {currentProject ? currentProject.name : "personal-os"}
            </span>
          </div>
        </div>

        {/* Right header actions: Live Office button & New Mission */}
        <div className="flex items-center gap-2 sm:gap-3 shrink-0">
          <EventConnectionStatus status={connectionStatus} />

          {!isDedicatedOffice && (
            <button
              type="button"
              onClick={openOfficeInNewWindow}
              className="px-2.5 sm:px-3 py-1.5 rounded bg-workspace-card hover:bg-workspace-hover text-workspace-text border border-workspace-border text-xs font-medium flex items-center gap-1.5 sm:gap-2 transition-all group"
              title="Open Daftar Live in separate window"
            >
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              <Building2 className="w-3.5 h-3.5 text-brand-accent group-hover:scale-110 transition-transform" />
              <span className="font-bold text-xs hidden sm:inline">Live Office</span>
            </button>
          )}

          <div className="hidden sm:block">
            <Link
              to={
                currentProject
                  ? `/app/projects/${projectId}${previewMode ? "?preview=true" : ""}#composer`
                  : previewMode
                  ? "/app?preview=true"
                  : "/app"
              }
              className="btn-neo bg-brand-accent text-brand-ink text-xs px-3.5 py-1.5 uppercase font-bold tracking-wider flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5 stroke-[3]" />
              <span>New Mission</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main Surface Layout */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Desktop Sidebar */}
        {!hideSidebar && (
          <div className="hidden md:flex">
            <ProjectSidebar />
          </div>
        )}

        {/* Mobile Slide-out Sidebar Drawer */}
        {mobileMenuOpen && !hideSidebar && (
          <div className="fixed inset-0 z-50 md:hidden flex">
            <div
              className="fixed inset-0 bg-black/70 backdrop-blur-sm"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 w-72 max-w-[80vw] h-full flex flex-col bg-workspace-surface shadow-2xl">
              <ProjectSidebar />
            </div>
          </div>
        )}

        {/* Main Canvas */}
        <main className="flex-1 overflow-y-auto bg-workspace-bg flex flex-col">
          {children}
        </main>
      </div>
    </div>
  );
};

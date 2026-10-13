import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  CheckSquare,
  FolderGit2,
  Building2,
  Settings,
  ExternalLink,
  ChevronRight,
} from "lucide-react";
import { useOffice } from "../context/OfficeContext";
import { useProjects } from "../context/ProjectContext";
import { ProjectSwitcher } from "./ProjectSwitcher";

export const ProjectSidebar: React.FC = () => {
  const location = useLocation();
  const { currentProject, agents, isBackendAvailable } = useProjects();
  const { agentsState, selectAgent, selectedAgentId } = useOffice();

  const projectId = currentProject?.id || "10000000-0000-4000-8000-000000000001";

  const isDashboard =
    location.pathname === `/app/projects/${projectId}` ||
    location.pathname === `/app/projects/${projectId}/` ||
    location.pathname === "/app";
  const isMissions = location.pathname.includes("/missions");
  const isOffice = location.pathname.includes("/office");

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
    <aside className="w-64 bg-workspace-surface border-r border-workspace-border flex flex-col justify-between shrink-0 font-sans z-20">
      <div className="p-4 space-y-6">
        {/* Brand header */}
        <div className="flex items-center justify-between px-1">
          <Link to="/" className="flex items-center gap-2 group">
            <span className="font-display text-2xl font-black tracking-tight text-workspace-text group-hover:text-white transition-colors">
              daftar<span className="text-brand-accent">.</span>
            </span>
            <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 border border-black bg-brand-terracotta text-white rounded">
              दफ़्तर
            </span>
          </Link>
          <span
            className={`w-2 h-2 rounded-full ${
              isBackendAvailable ? "bg-emerald-400" : "bg-brand-accent"
            }`}
            title={isBackendAvailable ? "Backend Connected" : "Local Preview Mode"}
          />
        </div>

        {/* Project Selector dropdown */}
        <div className="px-1">
          <label className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted block mb-1.5">
            Project
          </label>
          <ProjectSwitcher />
        </div>

        {/* Primary Navigation */}
        <nav className="space-y-1">
          <Link
            to={`/app/projects/${projectId}`}
            className={`flex items-center gap-3 px-3 py-2 rounded-md text-xs font-bold transition-all ${
              isDashboard && !isOffice && !isMissions
                ? "bg-brand-accent text-brand-ink shadow-neo-sm"
                : "text-workspace-muted hover:text-workspace-text hover:bg-workspace-hover"
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Dashboard</span>
          </Link>

          <Link
            to={currentProject ? `/app/projects/${projectId}#missions` : "/app"}
            className={`flex items-center gap-3 px-3 py-2 rounded-md text-xs font-bold transition-all ${
              isMissions
                ? "bg-brand-accent text-brand-ink shadow-neo-sm"
                : "text-workspace-muted hover:text-workspace-text hover:bg-workspace-hover"
            }`}
          >
            <CheckSquare className="w-4 h-4 shrink-0" />
            <span>Missions</span>
          </Link>

          <Link
            to="/app"
            className="flex items-center gap-3 px-3 py-2 rounded-md text-xs font-bold text-workspace-muted hover:text-workspace-text hover:bg-workspace-hover transition-all"
          >
            <FolderGit2 className="w-4 h-4 shrink-0" />
            <span>Projects</span>
          </Link>

          <Link
            to={`/app/projects/${projectId}/office`}
            className={`flex items-center justify-between px-3 py-2 rounded-md text-xs font-bold transition-all ${
              isOffice
                ? "bg-brand-accent text-brand-ink shadow-neo-sm"
                : "text-workspace-muted hover:text-workspace-text hover:bg-workspace-hover"
            }`}
          >
            <div className="flex items-center gap-3">
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Office</span>
            </div>
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                openOfficeInNewWindow();
              }}
              title="Pop out in separate browser window"
              className="text-workspace-muted hover:text-white"
            >
              <ExternalLink className="w-3.5 h-3.5" />
            </button>
          </Link>

          <Link
            to="/app/settings"
            className="flex items-center gap-3 px-3 py-2 rounded-md text-xs font-bold text-workspace-muted hover:text-workspace-text hover:bg-workspace-hover transition-all"
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </Link>
        </nav>

        {/* YOUR TEAM Agent Summary in Sidebar */}
        <div className="pt-2 border-t border-workspace-border space-y-2">
          <div className="flex items-center justify-between px-1">
            <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-workspace-muted">
              Your Team
            </span>
            <span className="text-[10px] font-mono text-workspace-faint">
              {agents.filter((a) => a.enabled).length}/{agents.length} Online
            </span>
          </div>

          <div className="space-y-1.5">
            {agents.map((agent) => {
              const liveState = agentsState[agent.id];
              const isSelected = selectedAgentId === agent.id;
              const isWorking = liveState?.status === "ACTIVE";

              // Pixel icon emoji representation for sidebar
              const iconEmoji =
                agent.role === "MANAGER"
                  ? "👔"
                  : agent.role === "PRODUCT_MANAGER"
                  ? "📋"
                  : agent.role === "ENGINEER"
                  ? "💻"
                  : "🔍";

              return (
                <button
                  key={agent.id}
                  type="button"
                  onClick={() => selectAgent(agent.id)}
                  className={`w-full flex items-center justify-between p-2 rounded-md text-left transition-all ${
                    isSelected
                      ? "bg-workspace-card border border-brand-accent/50 text-white"
                      : "hover:bg-workspace-hover text-workspace-text"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="text-sm select-none shrink-0">{iconEmoji}</span>
                    <div className="truncate">
                      <div className="text-xs font-semibold truncate leading-tight">
                        {agent.display_name}
                      </div>
                      <div className="text-[10px] text-workspace-muted font-mono truncate">
                        {agent.role === "MANAGER"
                          ? "Planning & direction"
                          : agent.role === "PRODUCT_MANAGER"
                          ? "Product & research"
                          : agent.role === "ENGINEER"
                          ? "Implementation"
                          : "Quality & review"}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-1">
                    <span
                      className={`w-2 h-2 rounded-full ${
                        isWorking
                          ? "bg-emerald-400 animate-pulse"
                          : agent.enabled
                          ? "bg-emerald-500/80"
                          : "bg-zinc-600"
                      }`}
                    />
                    <span className="text-[10px] font-mono text-workspace-muted hidden xl:inline">
                      {isWorking ? "Active" : agent.enabled ? "Idle" : "M1"}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Bottom Profile / Account Pill */}
      <div className="p-4 border-t border-workspace-border flex items-center justify-between bg-workspace-card/40">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-full bg-brand-accent text-brand-ink font-bold flex items-center justify-center text-xs font-display">
            R
          </div>
          <div className="truncate">
            <div className="text-xs font-bold text-workspace-text truncate leading-tight">
              rupesh
            </div>
            <div className="text-[10px] font-mono text-workspace-muted truncate">
              @rupeshhh007
            </div>
          </div>
        </div>

        <Link
          to="/"
          className="text-workspace-muted hover:text-white transition-colors"
          title="Return to Landing Page"
        >
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
    </aside>
  );
};

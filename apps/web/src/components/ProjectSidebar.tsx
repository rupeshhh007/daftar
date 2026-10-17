import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  Home,
  Radio,
  MessageSquare,
  Terminal,
  FolderKanban,
  Settings,
  ChevronDown,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutDashboard,
  Users,
  Building2,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export interface ProjectSidebarProps {
  onCollapseChange?: (collapsed: boolean) => void;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({ onCollapseChange }) => {
  const location = useLocation();
  const { currentProject, projects, selectProject, previewMode } = useProjects();

  const [isCollapsed, setIsCollapsed] = useState(() => {
    try {
      return localStorage.getItem("daftar_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });

  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);

  // Sync collapse state with localStorage and parent
  const toggleCollapse = () => {
    setIsCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem("daftar_sidebar_collapsed", String(next));
      } catch {}
      onCollapseChange?.(next);
      return next;
    });
  };

  const isChat = location.pathname.startsWith("/app/chat");
  const isBuild = location.pathname.startsWith("/app/build");
  const isProjects =
    (location.pathname === "/app" || location.pathname.startsWith("/app/projects")) &&
    !isChat &&
    !isBuild &&
    !location.pathname.includes("/office");
  const isOffice = location.pathname.includes("/office");

  // Contextual project info
  const projectId = currentProject?.id || (projects.length > 0 ? projects[0].id : "default");
  const projectName = currentProject?.name || (projects.length > 0 ? projects[0].name : "Concurrent Test");

  const withPreview = (path: string) => {
    if (!previewMode) return path;
    const hashIdx = path.indexOf("#");
    if (hashIdx !== -1) {
      const base = path.substring(0, hashIdx);
      const hash = path.substring(hashIdx);
      return `${base}${base.includes("?") ? "&" : "?"}preview=true${hash}`;
    }
    return `${path}${path.includes("?") ? "&" : "?"}preview=true`;
  };

  const navItems = [
    {
      id: "home",
      label: "Home",
      icon: Home,
      to: "/",
      isActive: location.pathname === "/",
    },
    {
      id: "office",
      label: "Office",
      icon: Radio,
      to: withPreview(`/app/projects/${projectId}/office`),
      isActive: isOffice,
      hasDot: true,
    },
    {
      id: "chat",
      label: "Chat",
      icon: MessageSquare,
      to: "/app/chat",
      isActive: isChat,
    },
    {
      id: "build",
      label: "Build",
      icon: Terminal,
      to: "/app/build",
      isActive: isBuild,
    },
    {
      id: "projects",
      label: "Projects",
      icon: FolderKanban,
      to: withPreview("/app"),
      isActive: isProjects,
    },
  ];

  return (
    <aside
      aria-label="Main Navigation"
      style={{ width: isCollapsed ? "68px" : "210px" }}
      className="bg-[#111310] text-[#EDEBE6] flex flex-col justify-between shrink-0 select-none border-r border-[#20221B] h-full font-sans z-30 transition-[width] duration-250 ease-in-out relative overflow-x-hidden"
    >
      {/* Top Header: Logo + Collapse Toggle */}
      <div className="p-3.5 space-y-4">
        <div className="flex items-center justify-between px-1">
          <Link to="/" className="flex items-center gap-2 group min-w-0" title="Daftar Home">
            <span className="font-serif text-2xl font-bold tracking-tight text-white transition-colors flex items-center">
              D{(!isCollapsed) && <span>aftar</span>}
              <span className="text-[#D2F832]">.</span>
            </span>
          </Link>

          {/* Smooth Collapse Button */}
          <button
            type="button"
            onClick={toggleCollapse}
            aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
            className="p-1.5 rounded-lg text-[#8C887E] hover:text-white hover:bg-[#1A1D18] transition-colors"
            title={isCollapsed ? "Expand navigation (Ctrl+B)" : "Collapse navigation"}
          >
            {isCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        </div>

        {/* Primary Navigation Links */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                to={item.to}
                title={isCollapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-xl text-xs font-medium transition-all group ${
                  isCollapsed ? "justify-center p-2.5" : "justify-between px-3 py-2"
                } ${
                  item.isActive
                    ? "bg-[#D2F832] text-[#111310] font-bold shadow-xs"
                    : "text-[#EDEBE6]/80 hover:text-white hover:bg-[#1A1D18]"
                }`}
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <Icon
                    className={`w-4 h-4 shrink-0 transition-transform group-hover:scale-105 ${
                      item.isActive ? "text-[#111310] stroke-[2.4]" : "text-[#8C887E]"
                    }`}
                  />
                  {!isCollapsed && (
                    <span className="truncate transition-opacity duration-150">
                      {item.label}
                    </span>
                  )}
                </div>
                {!isCollapsed && item.hasDot && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864] shrink-0" />
                )}
                {isCollapsed && item.hasDot && (
                  <span className="absolute top-1 right-1 w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Workspace Pill (When on Projects/Missions) */}
        {!isCollapsed && (
          <div className="pt-2 border-t border-[#20221B] space-y-1.5 animate-in fade-in duration-150">
            <div className="text-[10px] font-mono tracking-wider text-[#8C887E] uppercase px-2">
              Workspace
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProjectDropdownOpen(!projectDropdownOpen)}
                className="w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg bg-[#181A15] border border-[#262820] text-xs font-medium text-white hover:border-[#383A30] transition-colors"
                title={projectName}
              >
                <span className="truncate pr-1 text-left">{projectName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-[#8C887E] shrink-0" />
              </button>

              {/* Projects dropdown */}
              {projectDropdownOpen && (
                <div className="absolute top-full left-0 right-0 mt-1 bg-[#161813] border border-[#262820] rounded-xl shadow-2xl p-1 z-50 max-h-48 overflow-y-auto space-y-0.5">
                  {projects.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        selectProject(p.id);
                        setProjectDropdownOpen(false);
                      }}
                      className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate transition-colors ${
                        p.id === projectId
                          ? "bg-[#D2F832]/10 text-[#D2F832] font-semibold"
                          : "text-[#EDEBE6]/80 hover:bg-[#20221B] hover:text-white"
                      }`}
                    >
                      {p.name}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Contextual Workspace Sub-links */}
            <div className="pt-2 space-y-0.5">
              <Link
                to={withPreview(`/app/projects/${projectId}`)}
                className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  isProjects && !location.hash
                    ? "bg-[#D2F832]/10 text-[#D2F832] font-semibold"
                    : "text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#181A15]"
                }`}
              >
                <LayoutDashboard className="w-3.5 h-3.5 shrink-0" />
                <span>Dashboard</span>
              </Link>

              <Link
                to={withPreview(`/app/projects/${projectId}#agents`)}
                className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  location.hash === "#agents"
                    ? "bg-[#D2F832]/10 text-[#D2F832] font-semibold"
                    : "text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#181A15]"
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Agents</span>
              </Link>

              <Link
                to={withPreview(`/app/projects/${projectId}/office`)}
                className={`flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  isOffice
                    ? "bg-[#D2F832]/10 text-[#D2F832] font-semibold"
                    : "text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#181A15]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Office</span>
                </div>
                <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
              </Link>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Section: Cozy Studio Artwork & Profile */}
      <div className="p-3 space-y-3 border-t border-[#20221B]">
        {/* Pixel Art Living Office Companion Frame */}
        <Link
          to={withPreview(`/app/projects/${projectId}/office`)}
          className={`block relative rounded-xl overflow-hidden border border-[#20221B] group shadow-sm bg-[#0E1017] transition-all ${
            isCollapsed ? "h-10" : "h-16"
          }`}
          title="Open Daftar Live Office"
        >
          <img
            src="/assets/cozy_pixel_desk.png"
            alt="Cozy Studio Vignette"
            className="w-full h-full object-cover pixelated opacity-80 group-hover:opacity-100 transition-opacity"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          <div className="absolute bottom-1 left-2 right-2 flex items-center justify-between text-[10px] font-mono text-white">
            {!isCollapsed && <span className="tracking-wide">Cozy Studio</span>}
            <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
          </div>
        </Link>

        {/* User Profile Card */}
        <div className={`flex items-center justify-between ${isCollapsed ? "px-0 justify-center" : "px-1"}`}>
          <div className="flex items-center gap-2 min-w-0" title="rupesh · Online">
            <img
              src="/assets/avatars/user_avatar.png"
              alt="rupesh"
              className="w-6 h-6 rounded-md pixelated bg-[#1C1F1A] border border-[#282B24] shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
            {!isCollapsed && (
              <div className="min-w-0">
                <div className="text-xs font-semibold text-white truncate leading-tight">
                  rupesh
                </div>
                <div className="text-[10px] font-mono text-[#2BB864] flex items-center gap-1 leading-tight">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                  <span>Online</span>
                </div>
              </div>
            )}
          </div>

          {!isCollapsed && (
            <Link
              to={withPreview("/app/settings")}
              className="text-[#8C887E] hover:text-white transition-colors p-1 rounded-md hover:bg-[#181A15]"
              title="Settings"
            >
              <Settings className="w-3.5 h-3.5" />
            </Link>
          )}
        </div>
      </div>
    </aside>
  );
};

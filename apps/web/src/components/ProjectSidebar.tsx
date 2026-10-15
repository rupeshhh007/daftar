import React, { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  Home,
  Radio,
  MessageSquare,
  Terminal,
  FolderKanban,
  CheckSquare,
  FileText,
  Users,
  Activity,
  Settings,
  ChevronDown,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const ProjectSidebar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { currentProject, projects, selectProject, previewMode } = useProjects();

  const [projectDropdownOpen, setProjectDropdownOpen] = useState(false);

  const isChat = location.pathname.startsWith("/app/chat");
  const isBuild = location.pathname.startsWith("/app/build");
  const isProjects =
    (location.pathname === "/app" || location.pathname.startsWith("/app/projects")) &&
    !isChat &&
    !isBuild &&
    !location.pathname.includes("/office");
  const isOffice = location.pathname.includes("/office");
  const isMissions = location.pathname.includes("/missions") || location.hash === "#missions";
  const isAgents = location.hash === "#agents";
  const isFiles = location.hash === "#files";
  const isActivity = location.hash === "#activity";

  // Contextual project info
  const projectId = currentProject?.id || (projects.length > 0 ? projects[0].id : "default");
  const projectName = currentProject?.name || (projects.length > 0 ? projects[0].name : "Concurrent Test");

  // Show project context section only when on project/mission specific pages
  const showProjectContext = isProjects || isMissions || isAgents || isFiles || isActivity;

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
      id: "live",
      label: "Live",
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
      isActive: isProjects && !isMissions,
    },
    {
      id: "missions",
      label: "Missions",
      icon: CheckSquare,
      to: withPreview(`/app/projects/${projectId}#missions`),
      isActive: isMissions,
    },
  ];

  const secondaryNavItems = [
    {
      id: "files",
      label: "Files",
      icon: FileText,
      to: withPreview(`/app/projects/${projectId}#files`),
      isActive: isFiles,
    },
    {
      id: "agents",
      label: "Agents",
      icon: Users,
      to: withPreview(`/app/projects/${projectId}#agents`),
      isActive: isAgents,
    },
    {
      id: "activity",
      label: "Activity",
      icon: Activity,
      to: withPreview(`/app/projects/${projectId}#activity`),
      isActive: isActivity,
    },
  ];

  return (
    <aside className="w-[188px] sm:w-[200px] bg-[#111310] text-[#EDEBE6] flex flex-col justify-between shrink-0 select-none border-r border-[#20221B] h-full overflow-y-auto font-sans z-30">
      {/* Top Branding & Main Nav */}
      <div className="p-3.5 space-y-4">
        {/* Brand Logo */}
        <div className="px-2 py-1 flex items-center justify-between">
          <Link to="/" className="flex items-center gap-2 group">
            <span className="font-serif text-2xl font-bold tracking-tight text-white group-hover:text-white transition-colors flex items-center">
              Daftar<span className="text-[#D2F832]">.</span>
            </span>
          </Link>
        </div>

        {/* Primary Navigation */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                to={item.to}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group ${
                  item.isActive
                    ? "bg-[#D2F832] text-[#111310] font-bold shadow-sm"
                    : "text-[#EDEBE6]/80 hover:text-white hover:bg-[#1A1D18]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 transition-transform group-hover:scale-105 ${
                      item.isActive ? "text-[#111310] stroke-[2.4]" : "text-[#8C887E]"
                    }`}
                  />
                  <span>{item.label}</span>
                </div>
                {item.hasDot && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864] animate-pulse" />
                )}
              </Link>
            );
          })}
        </nav>

        {/* Workspace Context Section (Visible on Projects & Missions) */}
        {showProjectContext && (
          <div className="pt-2 border-t border-[#20221B] space-y-2">
            <div className="text-[10px] font-mono tracking-wider text-[#8C887E] uppercase px-3">
              Workspace
            </div>

            <div className="relative">
              <button
                type="button"
                onClick={() => setProjectDropdownOpen(!projectDropdownOpen)}
                className="w-full flex items-center justify-between px-3 py-1.5 rounded-lg bg-[#181A15] border border-[#262820] text-xs font-medium text-white hover:border-[#383A30] transition-colors"
                title={projectName}
              >
                <span className="truncate pr-1">{projectName}</span>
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
                        navigate(withPreview(`/app/projects/${p.id}`));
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

            {/* Context Sub-Navigation */}
            <div className="space-y-0.5 pt-1">
              <Link
                to={withPreview(`/app/projects/${projectId}`)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs transition-colors ${
                  location.pathname === `/app/projects/${projectId}` && !location.hash
                    ? "text-[#D2F832] font-semibold"
                    : "text-[#8C887E] hover:text-[#EDEBE6]"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                <span>Dashboard</span>
              </Link>

              <Link
                to={withPreview(`/app/projects/${projectId}#agents`)}
                className={`flex items-center gap-2 px-3 py-1.5 rounded-md text-xs transition-colors ${
                  isAgents ? "text-[#D2F832] font-semibold" : "text-[#8C887E] hover:text-[#EDEBE6]"
                }`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                <span>Agents</span>
              </Link>

              <Link
                to={withPreview(`/app/projects/${projectId}/office`)}
                className="flex items-center justify-between px-3 py-1.5 rounded-md text-xs text-[#8C887E] hover:text-[#EDEBE6] transition-colors"
              >
                <div className="flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-current opacity-70" />
                  <span>Office</span>
                </div>
                <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864] animate-pulse" />
              </Link>
            </div>
          </div>
        )}

        {/* Secondary Navigation */}
        <div className="pt-2 border-t border-[#20221B] space-y-1">
          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                to={item.to}
                className={`w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  item.isActive
                    ? "text-[#D2F832] bg-[#181A15]"
                    : "text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#181A15]"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Bottom Profile & Studio Artwork matching Reference 01, 02, 03, 04 */}
      <div className="p-3.5 space-y-3 border-t border-[#20221B]">
        {/* Pixel Art Living Office Companion Frame */}
        <Link
          to={withPreview(`/app/projects/${projectId}/office`)}
          className="block relative rounded-xl overflow-hidden border border-[#20221B] group shadow-sm bg-[#0E1017]"
          title="Open Daftar Live Office"
        >
          <img
            src="/assets/cozy_pixel_desk.png"
            alt="Cozy Studio Vignette"
            className="w-full h-16 object-cover pixelated opacity-80 group-hover:opacity-100 transition-opacity"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent" />
          <div className="absolute bottom-1.5 left-2 right-2 flex items-center justify-between text-[10px] font-mono text-white">
            <span className="tracking-wide">Cozy Studio</span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864] animate-pulse" />
          </div>
        </Link>

        {/* User Profile Card */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/assets/avatars/user_avatar.png"
              alt="rupesh"
              className="w-6 h-6 rounded-md pixelated bg-[#1C1F1A] border border-[#282B24] shrink-0"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = "none";
              }}
            />
            <div className="min-w-0">
              <div className="text-xs font-semibold text-white truncate leading-tight">
                rupesh
              </div>
              <div className="text-[10px] font-mono text-[#2BB864] flex items-center gap-1 leading-tight">
                <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                <span>Online</span>
              </div>
            </div>
          </div>

          <Link
            to={withPreview("/app/settings")}
            className="text-[#8C887E] hover:text-white transition-colors p-1 rounded-md hover:bg-[#181A15]"
            title="Settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </Link>
        </div>
      </div>
    </aside>
  );
};

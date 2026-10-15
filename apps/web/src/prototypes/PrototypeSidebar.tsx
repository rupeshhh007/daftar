import React from "react";
import { Link, useLocation } from "react-router-dom";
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

interface PrototypeSidebarProps {
  activeItem?: "chat" | "build" | "projects" | "missions" | "home" | "live";
  workspaceName?: string;
  isProjectsSubmenuExpanded?: boolean;
}

export const PrototypeSidebar: React.FC<PrototypeSidebarProps> = ({
  activeItem,
  workspaceName,
  isProjectsSubmenuExpanded = false,
}) => {
  const location = useLocation();
  const currentActive =
    activeItem ||
    (location.pathname.includes("/build")
      ? "build"
      : location.pathname.includes("/chat")
      ? "chat"
      : location.pathname.includes("/projects")
      ? "projects"
      : location.pathname.includes("/missions")
      ? "missions"
      : "home");

  const navItems = [
    { id: "home", label: "Home", icon: Home, to: "/prototype" },
    { id: "live", label: "Live", icon: Radio, to: "/app/projects/default/office", hasDot: true },
    { id: "chat", label: "Chat", icon: MessageSquare, to: "/prototype/chat" },
    { id: "build", label: "Build", icon: Terminal, to: "/prototype/build" },
    { id: "projects", label: "Projects", icon: FolderKanban, to: "/prototype/projects" },
    { id: "missions", label: "Missions", icon: CheckSquare, to: "/prototype/missions" },
  ];

  const secondaryNavItems = [
    { id: "files", label: "Files", icon: FileText, to: "/prototype/projects" },
    { id: "agents", label: "Agents", icon: Users, to: "/prototype/missions" },
    { id: "activity", label: "Activity", icon: Activity, to: "/prototype/build" },
  ];

  return (
    <aside className="w-[188px] sm:w-[200px] bg-[#111310] text-[#EDEBE6] flex flex-col justify-between shrink-0 select-none border-r border-[#20221B] h-full overflow-y-auto">
      {/* Top Branding & Main Nav */}
      <div className="p-3.5 space-y-4">
        {/* Brand Logo */}
        <div className="px-2 py-1 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="font-serif text-2xl font-bold tracking-tight text-white flex items-center">
              Daftar<span className="text-[#D2F832]">.</span>
            </span>
          </div>
        </div>

        {/* Primary Navigation */}
        <nav className="space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = currentActive === item.id;

            return (
              <Link
                key={item.id}
                to={item.to}
                className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium transition-all group ${
                  isActive
                    ? "bg-[#D2F832] text-[#111310] font-bold shadow-sm"
                    : "text-[#EDEBE6]/80 hover:text-white hover:bg-[#1A1D18]"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Icon
                    className={`w-4 h-4 transition-transform group-hover:scale-105 ${
                      isActive ? "text-[#111310] stroke-[2.4]" : "text-[#8C887E]"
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
        {workspaceName && (
          <div className="pt-2 border-t border-[#20221B] space-y-1">
            <div className="px-2 text-[10px] font-mono uppercase tracking-wider text-[#6E6B63]">
              Workspace
            </div>
            <button
              type="button"
              className="w-full px-2.5 py-1.5 rounded-md bg-[#161814] border border-[#282B24] text-xs text-[#EDEBE6] flex items-center justify-between hover:bg-[#1D201A] transition-colors"
            >
              <span className="truncate max-w-[130px] font-sans text-left">{workspaceName}</span>
              <ChevronDown className="w-3 h-3 text-[#8C887E] shrink-0" />
            </button>

            {isProjectsSubmenuExpanded && (
              <div className="pl-2 pt-1 space-y-0.5 text-xs text-[#8C887E]">
                <div className="px-2 py-1 rounded hover:text-white cursor-pointer flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6E6B63]" />
                  <span>Dashboard</span>
                </div>
                <div className="px-2 py-1 rounded hover:text-white cursor-pointer flex items-center gap-2">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#6E6B63]" />
                  <span>Agents</span>
                </div>
                <div className="px-2 py-1 rounded hover:text-white cursor-pointer flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#6E6B63]" />
                    <span>Office</span>
                  </div>
                  <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864]" />
                </div>
              </div>
            )}
          </div>
        )}

        {/* Secondary Utility Links */}
        <div className="pt-2 border-t border-[#20221B] space-y-1">
          {secondaryNavItems.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.id}
                to={item.to}
                className="w-full flex items-center gap-2.5 px-3 py-1.5 rounded-lg text-xs text-[#8C887E] hover:text-[#EDEBE6] hover:bg-[#1A1D18] transition-colors"
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </div>

      {/* Bottom User Profile & Studio Vignette */}
      <div className="p-3 border-t border-[#20221B] space-y-3 bg-[#0D0F0C]">
        {/* Cozy Studio Miniature Frame */}
        <div className="relative rounded-lg overflow-hidden border border-[#252820] aspect-[16/9] group cursor-pointer shadow-inner">
          <img
            src="/assets/cozy_pixel_desk.png"
            alt="Cozy Studio"
            className="w-full h-full object-cover pixelated opacity-85 group-hover:opacity-100 transition-opacity group-hover:scale-105 duration-300"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent flex items-end p-1.5 justify-between">
            <span className="text-[10px] font-sans font-medium text-[#EDEBE6]/90 truncate">
              Cozy Studio
            </span>
            <span className="w-1.5 h-1.5 rounded-full bg-[#2BB864] shrink-0" />
          </div>
        </div>

        {/* User Status Bar */}
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2 min-w-0">
            <img
              src="/assets/avatars/user_avatar.png"
              alt="Avatar"
              className="w-6 h-6 rounded pixelated border border-[#2B2E26] shrink-0"
            />
            <div className="min-w-0 leading-tight">
              <div className="text-xs font-semibold text-[#EDEBE6] truncate">rupesh</div>
              <div className="text-[10px] text-[#2BB864] flex items-center gap-1 font-mono">
                <span className="w-1 h-1 rounded-full bg-[#2BB864]" />
                <span>Online</span>
              </div>
            </div>
          </div>
          <button
            type="button"
            className="text-[#6E6B63] hover:text-[#EDEBE6] transition-colors p-1"
            title="Settings"
          >
            <Settings className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );
};

import React from "react";
import { Link, useLocation } from "react-router-dom";
import {
  LayoutDashboard,
  CheckSquare,
  Users,
  FolderGit2,
  Building2,
  FileText,
  Activity,
  Settings,
  ChevronsLeft,
  ChevronRight,
  ChevronDown,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const ProjectSidebar: React.FC = () => {
  const location = useLocation();
  const { currentProject, projects, selectProject, previewMode } = useProjects();

  const [projectDropdownOpen, setProjectDropdownOpen] = React.useState(false);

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

  const projectId = currentProject?.id || "10000000-0000-4000-8000-000000000001";
  const projectName = currentProject?.name || "personal-os";

  const isProjects = location.pathname === "/app" || location.pathname === "/app/";
  const isDashboard =
    (location.pathname === `/app/projects/${projectId}` ||
      location.pathname === `/app/projects/${projectId}/`) &&
    !isProjects;
  const isMissions = location.pathname.includes("/missions") || location.hash === "#missions";
  const isAgents = location.hash === "#agents";
  const isFiles = location.hash === "#files";
  const isActivity = location.hash === "#activity";
  const isOffice = location.pathname.includes("/office");
  const isSettings = location.pathname.includes("/settings");

  return (
    <aside className="w-60 bg-[#0c0e14] border-r border-[#1e2333] flex flex-col justify-between shrink-0 font-sans z-30 select-none">
      <div className="p-4 space-y-4">
        {/* Brand header matching Reference 02 */}
        <div className="flex items-center justify-between px-1">
          <Link to="/" className="flex items-center gap-1 group">
            <span className="font-sans text-2xl font-black tracking-tight text-white group-hover:text-[#d2f832] transition-colors">
              daftar<span className="text-[#d2f832]">.</span>
            </span>
          </Link>
          <button
            type="button"
            className="text-[#5a627a] hover:text-white transition-colors p-1"
            title="Collapse sidebar"
          >
            <ChevronsLeft className="w-4 h-4" />
          </button>
        </div>

        {/* Project Selector pill matching Reference 02 */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setProjectDropdownOpen((prev) => !prev)}
            className="w-full flex items-center justify-between px-3 py-2 rounded-lg bg-[#141722] hover:bg-[#1a1e2d] border border-[#222738] text-xs font-semibold text-[#edebe6] transition-colors"
          >
            <div className="flex items-center gap-2 truncate">
              <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
              <span className="truncate">{projectName}</span>
            </div>
            <ChevronDown className="w-3.5 h-3.5 text-[#8d93a5] shrink-0" />
          </button>

          {projectDropdownOpen && (
            <div className="absolute top-full left-0 w-full mt-1.5 bg-[#141722] border border-[#2b3145] rounded-lg shadow-2xl py-1 z-50">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    selectProject(p.id);
                    setProjectDropdownOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-[#1f2436] transition-colors ${
                    p.id === currentProject?.id ? "text-[#d2f832] font-bold" : "text-[#edebe6]"
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                  {p.id === currentProject?.id && <span className="text-[10px]">●</span>}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Primary Navigation matching Reference 02 exact menu list & active lime style */}
        <nav className="space-y-1 pt-1">
          {/* Dashboard (Active solid lime green) */}
          <Link
            to={withPreview(`/app/projects/${projectId}`)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isDashboard && !isOffice && !isMissions
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <LayoutDashboard className="w-4 h-4 shrink-0" />
            <span>Dashboard</span>
          </Link>

          {/* Missions */}
          <Link
            to={withPreview(`/app/projects/${projectId}#missions`)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isMissions
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <CheckSquare className="w-4 h-4 shrink-0" />
            <span>Missions</span>
          </Link>

          {/* Agents */}
          <Link
            to={withPreview(`/app/projects/${projectId}#agents`)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isAgents
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <Users className="w-4 h-4 shrink-0" />
            <span>Agents</span>
          </Link>

          {/* Projects */}
          <Link
            to={withPreview("/app")}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isProjects
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <FolderGit2 className="w-4 h-4 shrink-0" />
            <span>Projects</span>
          </Link>

          {/* Office */}
          <Link
            to={withPreview(`/app/projects/${projectId}/office`)}
            className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isOffice
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <div className="flex items-center gap-3">
              <Building2 className="w-4 h-4 shrink-0" />
              <span>Office</span>
            </div>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
          </Link>

          {/* Files */}
          <Link
            to={withPreview(`/app/projects/${projectId}#files`)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isFiles
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <FileText className="w-4 h-4 shrink-0" />
            <span>Files</span>
          </Link>

          {/* Activity */}
          <Link
            to={withPreview(`/app/projects/${projectId}#activity`)}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isActivity
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <Activity className="w-4 h-4 shrink-0" />
            <span>Activity</span>
          </Link>

          {/* Settings */}
          <Link
            to={withPreview("/app/settings")}
            className={`flex items-center gap-3 px-3 py-2 rounded-lg text-xs font-bold transition-all ${
              isSettings
                ? "bg-[#d2f832] text-[#0c0e14] shadow-sm"
                : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
            }`}
          >
            <Settings className="w-4 h-4 shrink-0" />
            <span>Settings</span>
          </Link>
        </nav>
      </div>

      {/* Bottom Profile Account matching Reference 02 */}
      <div className="p-3 border-t border-[#1e2333] flex items-center justify-between bg-[#0e1017]">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-full bg-[#edebe6] text-[#0c0e14] font-black flex items-center justify-center text-xs font-sans">
            R
          </div>
          <div className="truncate">
            <div className="text-xs font-bold text-[#edebe6] truncate leading-tight">
              rupesh
            </div>
            <div className="text-[10px] text-[#8d93a5] truncate">
              Free plan
            </div>
          </div>
        </div>

        <Link
          to="/"
          className="text-[#8d93a5] hover:text-white transition-colors p-1"
          title="Return to Landing Page"
        >
          <ChevronRight className="w-4 h-4" />
        </Link>
      </div>
    </aside>
  );
};

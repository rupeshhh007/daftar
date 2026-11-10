import { StudioSelect } from "./StudioSelect";
import React, { useState } from "react";
import { Link, useLocation } from "react-router-dom";
import {
  MessageSquare,
  Box,
  Folder,
  Building2,
  PanelLeftClose,
  PanelLeftOpen,
  LayoutDashboard,
  Users,
  Command,
  Plus,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";
import { useAuth } from "../context/AuthContext";

export interface ProjectSidebarProps {
  onCollapseChange?: (collapsed: boolean) => void;
  mobile?: boolean;
}

export const ProjectSidebar: React.FC<ProjectSidebarProps> = ({
  onCollapseChange,
  mobile = false,
}) => {
  const auth = useAuth();
  const { pathname, hash } = useLocation();
  const { currentProject, projects, selectProject, previewMode } =
    useProjects();
  const [storedCollapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("daftar_sidebar_collapsed") === "true";
    } catch {
      return false;
    }
  });
  const collapsed = !mobile && storedCollapsed;
  const project = currentProject || projects[0];
  const inProject = pathname.startsWith("/app/projects/");
  const withPreview = (path: string) => {
    const [base, anchor] = path.split("#");
    return `${base}${previewMode ? "?preview=true" : ""}${anchor ? `#${anchor}` : ""}`;
  };
  const toggle = () => {
    const next = !collapsed;
    setCollapsed(next);
    try {
      localStorage.setItem("daftar_sidebar_collapsed", String(next));
    } catch {
      /* Storage may be unavailable. */
    }
    onCollapseChange?.(next);
  };
  const items = [
    {
      label: "Chat",
      icon: MessageSquare,
      to: "/app/chat",
      active: pathname.startsWith("/app/chat"),
    },
    {
      label: "Build",
      icon: Box,
      to: "/app/build",
      active: pathname.startsWith("/app/build"),
    },
    {
      label: "Projects",
      icon: Folder,
      to: withPreview("/app"),
      active: pathname === "/app" || inProject,
    },
  ];
  const navigationItems = auth?.enabled
    ? [
        ...items.filter((item) => item.label === "Projects" || item.label === "Chat"),
        {
          label: "Team",
          icon: Users,
          to: "/app/team",
          active: pathname === "/app/team",
        },
      ]
    : items;
  return (
    <aside
      aria-label="Main Navigation"
      className={`studio-sidebar ${collapsed ? "is-collapsed" : ""}`}
    >
      <div className="sidebar-masthead">
        <Link to="/" className="studio-wordmark" title="Daftar Home">
          {collapsed ? "d." : "daftar."}
        </Link>
        {!mobile && <button
          type="button"
          className="sidebar-collapse"
          onClick={toggle}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
        >
          {collapsed ? (
            <PanelLeftOpen size={16} />
          ) : (
            <PanelLeftClose size={16} />
          )}
        </button>}
      </div>
      {auth?.enabled && auth.workspace && !collapsed && (
        <div className="sidebar-switcher sidebar-workspace-switcher">
          <StudioSelect
            aria-label="Switch workspace"
            value={auth.workspace.id}
            onValueChange={auth.selectWorkspace}
          >
              {auth.session?.workspaces?.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </StudioSelect>
          <Link className="icon-button" to="/app/new-workspace" aria-label="New workspace" title="New workspace">
            <Plus size={18} />
          </Link>
        </div>
      )}
      <nav className="studio-nav" aria-label="Workspace">
        {navigationItems.map(({ label, icon: Icon, to, active }) => (
          <Link
            key={label}
            to={to}
            aria-current={active ? "page" : undefined}
            title={collapsed ? label : undefined}
          >
            <Icon size={21} strokeWidth={1.8} />
            <span>{label}</span>
          </Link>
        ))}
      </nav>
      {inProject && project && !collapsed && (
        <div className="sidebar-project">
          <div className="sidebar-switcher">
            <StudioSelect
              aria-label="Switch project"
              value={project.id}
              onValueChange={(value) => void selectProject(value)}
            >
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </StudioSelect>
          </div>
          <Link
            to={withPreview(`/app/projects/${project.id}`)}
            aria-current={!hash ? "page" : undefined}
          >
            <LayoutDashboard size={16} />
            Dashboard
          </Link>
          <Link
            to={withPreview(`/app/projects/${project.id}#agents`)}
            aria-current={hash === "#agents" ? "page" : undefined}
          >
            <Users size={16} />
            Agents
          </Link>
        </div>
      )}
      <div className="sidebar-bottom">
        {project ? (
          <Link
            to={withPreview(`/app/projects/${project.id}/office`)}
            title="Open Office"
          >
            <Building2 size={21} />
            <span>Office</span>
            <span aria-hidden="true" className="sidebar-arrow">
              ↗
            </span>
          </Link>
        ) : (
          <span
            className="sidebar-unavailable"
            title="Create a project to open its office"
          >
            <Building2 size={21} />
            <span>Office</span>
          </span>
        )}
        {!collapsed && (
          <button
            type="button"
            className="sidebar-command"
            onClick={() =>
              window.dispatchEvent(
                new KeyboardEvent("keydown", { key: "k", metaKey: true }),
              )
            }
          >
            <Command size={14} />
            <span>Quick switch</span>
            <kbd>⌘ K</kbd>
          </button>
        )}
      </div>
    </aside>
  );
};

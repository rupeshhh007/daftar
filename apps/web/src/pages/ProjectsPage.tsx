import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Search,
  ArrowRight,
  AlertCircle,
  FolderGit2,
  X,
  Sparkles,
} from "lucide-react";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_PROJECT_METADATA } from "../fixtures/contractFixtures";
import type { ProjectResponse } from "../types";

function formatRelativeTime(dateString?: string | null): string {
  if (!dateString) return "Recently";
  const date = new Date(dateString);
  const now = new Date();
  const diffSec = Math.max(1, Math.floor((now.getTime() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  if (diffSec < 3600) return `Updated ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `Updated ${Math.floor(diffSec / 3600)}h ago`;
  if (diffSec < 7 * 86400) return `Updated ${Math.floor(diffSec / 86400)}d ago`;
  return `Updated ${Math.floor(diffSec / (7 * 86400))}w ago`;
}

type ProjectStatusType = "workspace" | "active" | "planning" | "completed" | "on_hold";

export function getProjectStatus(
  project: ProjectResponse,
  previewMode: boolean
): { label: string; type: ProjectStatusType } {
  if (previewMode && FIXTURE_PROJECT_METADATA[project.id]) {
    return {
      label: FIXTURE_PROJECT_METADATA[project.id].label,
      type: FIXTURE_PROJECT_METADATA[project.id].status,
    };
  }
  return { label: "Workspace", type: "workspace" };
}

export function getProjectRoles(
  project: ProjectResponse,
  previewMode: boolean
): Array<"MANAGER" | "PRODUCT_MANAGER" | "ENGINEER" | "REVIEWER"> {
  if (previewMode && FIXTURE_PROJECT_METADATA[project.id]) {
    return FIXTURE_PROJECT_METADATA[project.id].roles;
  }
  return ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"];
}

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    projects,
    createProject,
    selectProject,
    isBackendAvailable,
    previewMode,
    enablePreviewMode,
  } = useProjects();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ProjectStatusType>("all");
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Keyboard shortcut listener (⌘K or / to focus search, Esc to close modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        const input = document.getElementById("projects-search-input") as HTMLInputElement | null;
        input?.focus();
      } else if (e.key === "Escape" && isCreating) {
        setIsCreating(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCreating]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const proj = await createProject(name.trim(), desc.trim() || undefined);
      setName("");
      setDesc("");
      setIsCreating(false);
      navigate(previewMode ? `/app/projects/${proj.id}?preview=true` : `/app/projects/${proj.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (!previewMode && statusFilter !== "all") {
      setStatusFilter("all");
    }
  }, [previewMode, statusFilter]);

  const filteredProjects = projects.filter((p) => {
    const matchesSearch =
      p.name.toLowerCase().includes(search.toLowerCase()) ||
      (p.description && p.description.toLowerCase().includes(search.toLowerCase()));
    if (!matchesSearch) return false;
    if (statusFilter === "all") return true;
    const status = getProjectStatus(p, previewMode);
    return status.type === statusFilter;
  });

  const filterTabs = [
    { id: "all", label: `All (${projects.length})`, disabled: false },
    { id: "active", label: "Active", disabled: !previewMode },
    { id: "planning", label: "Planning", disabled: !previewMode },
    { id: "completed", label: "Completed", disabled: !previewMode },
    { id: "on_hold", label: "On Hold", disabled: !previewMode },
  ] as const;

  const renderStatusBadge = (type: ProjectStatusType, label: string) => {
    switch (type) {
      case "workspace":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-zinc-700/60 text-zinc-300 bg-zinc-800/40">
            <span className="w-1.5 h-1.5 rounded-full bg-zinc-400" />
            <span>{label}</span>
          </span>
        );
      case "active":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-emerald-500/40 text-emerald-400 bg-emerald-500/10">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
            <span>{label}</span>
          </span>
        );
      case "planning":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-purple-500/40 text-purple-400 bg-purple-500/10">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
            <span>{label}</span>
          </span>
        );
      case "on_hold":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-rose-500/40 text-rose-400 bg-rose-500/10">
            <span className="w-1.5 h-1.5 rounded-full bg-rose-400" />
            <span>{label}</span>
          </span>
        );
      case "completed":
        return (
          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-mono border border-teal-500/40 text-teal-400 bg-teal-500/10">
            <span className="w-1.5 h-1.5 rounded-full bg-teal-400" />
            <span>{label}</span>
          </span>
        );
    }
  };

  return (
    <div className="p-6 md:p-8 max-w-7xl mx-auto w-full space-y-6 font-sans select-none text-[#edebe6]">
      {/* Top Header matching Reference 01 */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2">
        <div>
          <h1 className="font-sans text-2xl md:text-3xl font-black text-white tracking-tight">
            Projects
          </h1>
          <p className="text-xs md:text-sm text-[#8d93a5] mt-1">
            Your multi-agent AI engineering workspaces.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="btn-neo bg-[#d2f832] hover:bg-[#c4ec00] text-[#0c0e14] text-xs px-4 py-2 uppercase font-black tracking-wider flex items-center gap-1.5 rounded-lg shadow-sm transition-all"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>New Project</span>
        </button>
      </div>

      {/* Backend Status Notice if Offline */}
      {!isBackendAvailable && !previewMode && (
        <div className="p-4 border border-amber-800/60 bg-amber-950/20 rounded-xl text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>
              Local backend is offline on http://localhost:8000. Start PostgreSQL & FastAPI to sync real projects.
            </span>
          </div>
          <button
            type="button"
            onClick={enablePreviewMode}
            className="btn-neo bg-amber-400 text-black text-xs px-3 py-1 font-mono uppercase rounded font-bold hover:bg-amber-300 transition-colors"
          >
            Explore with Sample Projects
          </button>
        </div>
      )}

      {/* Search and Filters Bar matching Reference 01 */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xl">
          <Search className="w-4 h-4 text-[#8d93a5] absolute left-3.5 top-3" />
          <input
            id="projects-search-input"
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects... (⌘K)"
            className="w-full pl-10 pr-9 py-2.5 bg-[#131318] border border-[#222738] rounded-lg text-xs text-[#edebe6] placeholder:text-[#5a627a] focus:outline-none focus:border-[#d2f832] transition-colors"
          />
          {search ? (
            <button
              type="button"
              onClick={() => setSearch("")}
              className="absolute right-3 top-2.5 text-[#8d93a5] hover:text-white"
              title="Clear search"
            >
              <X className="w-4 h-4" />
            </button>
          ) : (
            <div className="absolute right-3 top-2.5 hidden sm:flex items-center text-[10px] font-mono text-[#5a627a] border border-[#222738] px-1.5 py-0.5 rounded">
              ⌘K
            </div>
          )}
        </div>

        {/* Filter Pills */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 sm:pb-0 text-xs font-mono">
          {filterTabs.map((tab) => {
            const isSelected = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                disabled={tab.disabled}
                onClick={() => !tab.disabled && setStatusFilter(tab.id)}
                title={tab.disabled ? "Status filter available in sample preview mode" : undefined}
                className={`px-3 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                  tab.disabled
                    ? "opacity-35 cursor-not-allowed text-[#5a627a] border border-transparent"
                    : isSelected
                    ? "bg-[#222738] text-white font-bold border border-[#3b435e]"
                    : "text-[#8d93a5] hover:text-[#edebe6] hover:bg-[#141722]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Projects Grid */}
      {filteredProjects.length > 0 ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filteredProjects.map((proj) => {
            const status = getProjectStatus(proj, previewMode);
            const roles = getProjectRoles(proj, previewMode);
            const relativeTime = formatRelativeTime(proj.updated_at || proj.created_at);

            return (
              <div
                key={proj.id}
                className="border border-[#222738] bg-[#131318] hover:bg-[#161820] hover:border-[#383f56] rounded-xl p-5 flex flex-col justify-between space-y-4 transition-all duration-150 group shadow-lg"
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-sans font-bold text-base text-white group-hover:text-[#d2f832] transition-colors truncate">
                      {proj.name}
                    </span>
                    {renderStatusBadge(status.type, status.label)}
                  </div>

                  <p className="text-xs text-[#8d93a5] leading-relaxed line-clamp-2 min-h-[34px]">
                    {proj.description ||
                      "The core multi-agent AI engineering platform workspace with full automated planning."}
                  </p>
                </div>

                {/* Project metadata & agent transparent avatars */}
                <div className="pt-3 border-t border-[#1e2333] space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-[#8d93a5]">
                    {/* Character Portraits with Genuine Transparent Alpha */}
                    <div className="flex items-center gap-1.5">
                      {roles.map((role) => (
                        <div
                          key={role}
                          className="w-7 h-7 rounded border border-[#2b3145] bg-[#1a1e2b] flex items-center justify-center overflow-hidden"
                          title={role}
                        >
                          <AgentPixelAvatar role={role} variant="face" size="sm" />
                        </div>
                      ))}
                    </div>
                    <span className="text-[11px]">{previewMode ? `${roles.length} agents` : `${roles.length} roster roles`}</span>
                  </div>

                  <div className="flex items-center justify-between pt-1">
                    <span className="text-[11px] font-mono text-[#8d93a5]">
                      {relativeTime}
                    </span>

                    <Link
                      to={previewMode ? `/app/projects/${proj.id}?preview=true` : `/app/projects/${proj.id}`}
                      onClick={() => selectProject(proj.id)}
                      className="px-3 py-1 rounded-lg bg-[#1a1e2b] group-hover:bg-[#d2f832] group-hover:text-black text-[#edebe6] border border-[#2b3145] text-xs font-semibold flex items-center gap-1.5 transition-all"
                    >
                      <span>Open</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              </div>
            );
          })}

          {/* "+ New Project" Dashed Slot Card matching Reference 01 */}
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="border-2 border-dashed border-[#222738] hover:border-[#d2f832]/60 hover:bg-[#141722]/50 rounded-xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all group min-h-[190px]"
          >
            <div className="w-9 h-9 rounded-full bg-[#1a1e2b] border border-[#2b3145] group-hover:border-[#d2f832] group-hover:bg-[#d2f832]/10 flex items-center justify-center transition-all">
              <Plus className="w-4 h-4 text-[#8d93a5] group-hover:text-[#d2f832] transition-colors" />
            </div>
            <span className="font-sans font-bold text-sm text-[#edebe6] group-hover:text-white mt-3">
              + New Project
            </span>
            <span className="text-xs text-[#8d93a5] group-hover:text-[#a0a6b8] mt-1 max-w-[200px]">
              Start a new AI engineering workspace.
            </span>
          </button>
        </div>
      ) : (
        /* Empty State */
        <div className="border border-[#222738] bg-[#131318] rounded-xl p-12 text-center flex flex-col items-center justify-center space-y-4 max-w-lg mx-auto my-8">
          <div className="w-12 h-12 rounded-full bg-[#1a1e2b] border border-[#2b3145] flex items-center justify-center text-[#8d93a5]">
            <FolderGit2 className="w-6 h-6" />
          </div>
          <div>
            <h3 className="font-sans text-base font-bold text-white">
              {search ? `No projects match "${search}"` : "No engineering workspaces yet"}
            </h3>
            <p className="text-xs text-[#8d93a5] mt-1 max-w-sm">
              {search
                ? "Try clearing your query or switching filter tabs to see all projects."
                : "Create your first project to collaborate with autonomous AI agent teams on code, architecture, and planning."}
            </p>
          </div>

          <div className="flex items-center gap-3 pt-2">
            {search ? (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="px-4 py-2 rounded-lg bg-[#222738] hover:bg-[#2b3145] text-xs font-mono font-bold text-white transition-colors"
              >
                Clear Search
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setIsCreating(true)}
                className="btn-neo bg-[#d2f832] text-black text-xs px-4 py-2 uppercase font-black tracking-wider rounded-lg shadow-sm hover:bg-[#c4ec00] transition-colors"
              >
                + Create First Project
              </button>
            )}
          </div>
        </div>
      )}

      {/* Quick Create Dialog Modal */}
      {isCreating && (
        <div className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="w-full max-w-lg border border-[#2b3145] bg-[#141722] rounded-xl shadow-2xl p-6 space-y-5">
            <div className="flex items-center justify-between pb-3 border-b border-[#222738]">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#d2f832]" />
                <h2 className="font-sans font-bold text-sm text-white uppercase tracking-wider">
                  Initialize Engineering Project
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="text-[#8d93a5] hover:text-white transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-mono text-[#8d93a5] mb-1">
                    Project Name <span className="text-[#d2f832]">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    autoFocus
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="e.g. distributed-task-queue"
                    className="w-full p-2.5 bg-[#0c0e14] border border-[#222738] rounded-lg text-xs text-[#edebe6] placeholder:text-[#5a627a] focus:outline-none focus:border-[#d2f832]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono text-[#8d93a5] mb-1">
                    Description & Scope
                  </label>
                  <textarea
                    rows={3}
                    value={desc}
                    onChange={(e) => setDesc(e.target.value)}
                    placeholder="Describe repository goals, architecture, and technology stack..."
                    className="w-full p-2.5 bg-[#0c0e14] border border-[#222738] rounded-lg text-xs text-[#edebe6] placeholder:text-[#5a627a] focus:outline-none focus:border-[#d2f832] resize-none"
                  />
                </div>

                {/* Agent Team Preview */}
                <div className="p-3 bg-[#0c0e14] border border-[#222738] rounded-lg space-y-2">
                  <div className="text-[11px] font-mono text-[#8d93a5] flex items-center justify-between">
                    <span>Default Agent Roster</span>
                    <span className="text-[#d2f832]">4 Agents Assigned</span>
                  </div>
                  <div className="flex items-center gap-2">
                    {(["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"] as const).map(
                      (role) => (
                        <div
                          key={role}
                          className="w-8 h-8 rounded border border-[#2b3145] bg-[#141722] flex items-center justify-center overflow-hidden"
                          title={role}
                        >
                          <AgentPixelAvatar role={role} variant="face" size="sm" />
                        </div>
                      )
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="px-4 py-2 text-xs font-mono text-[#8d93a5] hover:text-white transition-colors"
                >
                  Cancel (Esc)
                </button>
                <button
                  type="submit"
                  disabled={submitting || !name.trim()}
                  className="btn-neo bg-[#d2f832] text-black text-xs px-4 py-2 uppercase font-black tracking-wider rounded-lg shadow-sm hover:bg-[#c4ec00] transition-colors disabled:opacity-50"
                >
                  {submitting ? "Initializing..." : "Create Project"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

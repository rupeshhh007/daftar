import React, { useState, useEffect, useMemo } from "react";
import { useNavigate, Link } from "react-router-dom";
import {
  Plus,
  Search,
  ArrowRight,
  AlertCircle,
  X,
  Sparkles,
  Copy,
  Check,
  Edit2,
  FolderKanban,
} from "lucide-react";
import { AgentPixelAvatar } from "../components/AgentPixelAvatar";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_PROJECT_METADATA } from "../fixtures/contractFixtures";
import type { ProjectResponse } from "../types";

export type ProjectStatusType = "workspace" | "active" | "planning" | "completed" | "on_hold";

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
    isLoading,
  } = useProjects();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | ProjectStatusType>("all");
  const [selectedProjectId, setSelectedProjectId] = useState<string>("");
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [isEditingNotes, setIsEditingNotes] = useState(false);

  // Auto-select first project when projects load if none selected
  useEffect(() => {
    if (projects.length > 0 && !selectedProjectId) {
      setSelectedProjectId(projects[0].id);
    }
  }, [projects, selectedProjectId]);

  // Keyboard shortcut listener (⌘K or Ctrl+K to focus search, Esc to close modal)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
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

  useEffect(() => {
    if (!previewMode && statusFilter !== "all") {
      setStatusFilter("all");
    }
  }, [previewMode, statusFilter]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const proj = await createProject(name.trim(), desc.trim() || undefined);
      setName("");
      setDesc("");
      setIsCreating(false);
      setSelectedProjectId(proj.id);
      navigate(previewMode ? `/app/projects/${proj.id}?preview=true` : `/app/projects/${proj.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(search.toLowerCase()) ||
        (p.description && p.description.toLowerCase().includes(search.toLowerCase()));
      if (!matchesSearch) return false;
      if (statusFilter === "all") return true;
      const status = getProjectStatus(p, previewMode);
      return status.type === statusFilter;
    });
  }, [projects, search, statusFilter, previewMode]);

  const filterTabs = [
    { id: "all", label: `All (${projects.length})`, disabled: false },
    { id: "active", label: "Active", disabled: !previewMode },
    { id: "planning", label: "Planning", disabled: !previewMode },
    { id: "completed", label: "Completed", disabled: !previewMode },
    { id: "on_hold", label: "On Hold", disabled: !previewMode },
  ] as const;

  const selectedProject = useMemo(() => {
    return projects.find((p) => p.id === selectedProjectId) || projects[0] || null;
  }, [projects, selectedProjectId]);

  const selectedIndex = useMemo(() => {
    if (!selectedProject) return 1;
    const idx = projects.findIndex((p) => p.id === selectedProject.id);
    return idx >= 0 ? idx + 1 : 1;
  }, [projects, selectedProject]);

  const handleCopyId = () => {
    if (!selectedProject) return;
    navigator.clipboard.writeText(selectedProject.id);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const getDeterministicColor = (str: string) => {
    const palette = [
      { bg: "bg-[#111310]", text: "text-[#D2F832]" },
      { bg: "bg-[#2A2924]", text: "text-white" },
      { bg: "bg-[#3A3830]", text: "text-[#E8F89A]" },
      { bg: "bg-[#1C1F1A]", text: "text-emerald-400" },
    ];
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % palette.length;
    return palette[index];
  };

  const formatDate = (dateString?: string | null) => {
    if (!dateString) return "Recently";
    try {
      const d = new Date(dateString);
      return d.toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return "Recently";
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-[#F5F1E8] text-[#111310] font-sans overflow-hidden select-none">
      {/* Top Header matching Reference 03 */}
      <header className="px-5 sm:px-6 py-3.5 border-b border-[#DDD9CF] flex flex-wrap items-center justify-between gap-3 shrink-0 bg-[#F5F1E8]">
        <div className="flex items-center gap-2 text-xs font-mono uppercase text-[#8C887E]">
          <span>PROJECTS</span>
          <span>/</span>
          <span className="font-bold text-[#111310]">
            {projects.length.toString().padStart(2, "0")}
          </span>
        </div>

        <div className="flex items-center gap-3">
          {/* Search Input */}
          <div className="relative flex items-center">
            <Search className="w-3.5 h-3.5 text-[#8C887E] absolute left-3 pointer-events-none" />
            <input
              id="projects-search-input"
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search projects... (⌘K)"
              className="w-44 sm:w-64 pl-8 pr-3 py-1.5 rounded-full bg-white/70 border border-[#DDD9CF] text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] transition-colors"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                className="absolute right-2.5 text-[#8C887E] hover:text-[#111310]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* New Project Button */}
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="px-3.5 py-1.5 rounded-full bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] font-bold text-xs flex items-center gap-1.5 transition-all shadow-xs active:scale-95"
          >
            <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
            <span>New Project</span>
          </button>
        </div>
      </header>

      {/* Backend Status Notice if Offline */}
      {!isBackendAvailable && !previewMode && (
        <div className="px-6 py-2.5 bg-amber-50 border-b border-amber-200 text-xs text-amber-900 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Backend is offline on <code>http://127.0.0.1:8000</code>. Syncing local workspaces.
            </span>
          </div>
          <button
            type="button"
            onClick={enablePreviewMode}
            className="px-3 py-1 bg-amber-200 hover:bg-amber-300 text-amber-900 font-mono text-[11px] rounded-lg transition-colors font-medium"
          >
            Explore with Sample Projects
          </button>
        </div>
      )}

      {/* Main 2-Column Editorial Canvas */}
      <div className="flex-1 flex flex-col lg:flex-row min-h-0 overflow-hidden">
        {/* Left Column: Editorial Index (60%) */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 lg:p-7 xl:p-8 space-y-6 min-w-0 border-b lg:border-b-0 lg:border-r border-[#DDD9CF]">
          {/* Masthead */}
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h1 className="font-serif text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight text-[#111310] flex items-center">
                <span>Projects</span>
                <span className="w-2.5 h-2.5 rounded-full bg-[#D2F832] inline-block ml-1" />
              </h1>
              <p className="text-xs sm:text-sm text-[#6E6B63]">
                Your multi-agent AI engineering workspaces.
              </p>
            </div>

            {/* Pixel Art Vignette Strip */}
            <div className="hidden sm:flex items-center gap-3 px-3 py-2 rounded-xl bg-[#EAE5D9]/70 border border-[#DDD9CF] shrink-0">
              <div className="w-14 h-12 rounded overflow-hidden shrink-0 bg-[#0E1017]">
                <img
                  src="/assets/cozy_pixel_desk.png"
                  alt=""
                  className="w-full h-full object-cover pixelated"
                />
              </div>
              <div className="text-left font-mono text-[9px] text-[#8C887E] leading-tight">
                <div>GOOD</div>
                <div>IDEAS</div>
                <div>BUILD</div>
                <div>BETTER DAYS.</div>
              </div>
              <Sparkles className="w-3 h-3 text-[#D2F832] shrink-0" />
            </div>
          </div>

          {/* Filter Pills */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs font-mono">
            {filterTabs.map((tab) => {
              const isSelected = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  disabled={tab.disabled}
                  onClick={() => !tab.disabled && setStatusFilter(tab.id)}
                  title={tab.disabled ? "Status filter available in sample preview mode" : undefined}
                  className={`px-3 py-1 rounded-full transition-colors whitespace-nowrap text-[11px] ${
                    tab.disabled
                      ? "opacity-35 cursor-not-allowed text-[#8C887E] border border-transparent"
                      : isSelected
                      ? "bg-[#111310] text-[#D2F832] font-bold"
                      : "bg-white/60 hover:bg-white text-[#6E6B63] hover:text-[#111310] border border-[#DDD9CF]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>

          {/* Projects Table */}
          <div className="space-y-1">
            {/* Table Column Headers */}
            <div className="grid grid-cols-12 px-4 py-2 text-[10px] font-mono uppercase tracking-wider text-[#8C887E] border-b border-[#DDD9CF]">
              <div className="col-span-1">#</div>
              <div className="col-span-5 lg:col-span-5">Project</div>
              <div className="hidden sm:block sm:col-span-3">Updated</div>
              <div className="col-span-4 sm:col-span-2">Status</div>
              <div className="col-span-2 sm:col-span-1 text-right"></div>
            </div>

            {/* Projects Rows or Empty State */}
            {isLoading ? (
              <div className="py-16 text-center text-xs font-mono text-[#8C887E] space-y-2">
                <div className="w-6 h-6 border-2 border-[#111310] border-t-transparent rounded-full animate-spin mx-auto" />
                <div>Loading workspaces...</div>
              </div>
            ) : filteredProjects.length === 0 ? (
              <div className="py-16 text-center rounded-2xl bg-white/40 border border-[#DDD9CF] p-8 space-y-3">
                <FolderKanban className="w-8 h-8 text-[#8C887E] mx-auto" />
                <h3 className="font-serif text-lg font-bold text-[#111310]">
                  {search ? "No matching workspaces" : "No workspaces created yet"}
                </h3>
                <p className="text-xs text-[#6E6B63] max-w-sm mx-auto">
                  {search
                    ? "Try adjusting your search terms to find what you need."
                    : "Create your first AI engineering workspace to start coordinating agents and building software."}
                </p>
                <button
                  type="button"
                  onClick={() => setIsCreating(true)}
                  className="px-4 py-2 rounded-xl bg-[#D2F832] text-[#111310] font-bold text-xs inline-flex items-center gap-1.5 shadow-sm"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create workspace</span>
                </button>
              </div>
            ) : (
              <div className="space-y-2 pt-1">
                {filteredProjects.map((proj, idx) => {
                  const isSelected = selectedProject?.id === proj.id;
                  const itemNumber = (idx + 1).toString().padStart(2, "0");
                  const colors = getDeterministicColor(proj.name);
                  const initial = proj.name.charAt(0).toUpperCase() || "W";
                  const status = getProjectStatus(proj, previewMode);
                  const roles = getProjectRoles(proj, previewMode);

                  return (
                    <div
                      key={proj.id}
                      onClick={() => {
                        setSelectedProjectId(proj.id);
                        selectProject(proj.id);
                      }}
                      className={`grid grid-cols-12 items-center px-4 py-3.5 rounded-2xl border transition-all cursor-pointer group ${
                        isSelected
                          ? "bg-[#E8F89A] border-[#D0E858] shadow-sm"
                          : "bg-white/40 hover:bg-white border-[#DDD9CF] hover:shadow-xs"
                      }`}
                    >
                      {/* Number Column */}
                      <div className="col-span-1 font-serif text-lg sm:text-2xl font-bold text-[#111310]">
                        {itemNumber}
                      </div>

                      {/* Project Icon & Title & Description */}
                      <div className="col-span-5 lg:col-span-5 flex items-start gap-2.5 sm:gap-3.5 pr-2">
                        {previewMode ? (
                          <div className="flex -space-x-1.5 shrink-0 mt-1">
                            {roles.slice(0, 3).map((r, i) => (
                              <AgentPixelAvatar key={i} role={r} size="sm" />
                            ))}
                          </div>
                        ) : (
                          <div
                            className={`w-9 h-9 sm:w-10 sm:h-10 rounded-xl ${colors.bg} ${colors.text} flex items-center justify-center font-bold text-xs sm:text-sm shrink-0 shadow-sm mt-0.5`}
                          >
                            {initial}
                          </div>
                        )}
                        <div className="min-w-0">
                          <h3
                            className="font-serif text-sm sm:text-base lg:text-lg font-bold text-[#111310] leading-snug group-hover:text-black truncate"
                            title={proj.name}
                          >
                            {proj.name}
                          </h3>
                          <p className="text-[11px] sm:text-xs text-[#6E6B63] leading-relaxed line-clamp-1 sm:line-clamp-2 mt-0.5">
                            {proj.description || "Multi-agent software engineering workspace."}
                          </p>
                        </div>
                      </div>

                      {/* Updated Date */}
                      <div className="hidden sm:block sm:col-span-3 text-xs font-mono text-[#6E6B63] truncate">
                        {formatDate(proj.updated_at || proj.created_at)}
                      </div>

                      {/* Status Pill */}
                      <div className="col-span-4 sm:col-span-2 text-xs font-medium text-[#111310] truncate">
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-mono bg-white/70 border border-[#DDD9CF]">
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              status.type === "active"
                                ? "bg-emerald-500 animate-pulse"
                                : status.type === "planning"
                                ? "bg-purple-500"
                                : status.type === "on_hold"
                                ? "bg-rose-500"
                                : status.type === "completed"
                                ? "bg-teal-500"
                                : "bg-[#8C887E]"
                            }`}
                          />
                          <span>{status.label}</span>
                        </span>
                      </div>

                      {/* Action Arrow Circle */}
                      <div className="col-span-2 sm:col-span-1 text-right">
                        <Link
                          to={
                            previewMode
                              ? `/app/projects/${proj.id}?preview=true`
                              : `/app/projects/${proj.id}`
                          }
                          onClick={(e) => {
                            e.stopPropagation();
                            selectProject(proj.id);
                          }}
                          aria-label={`Open workspace ${proj.name}`}
                          className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center ml-auto transition-transform group-hover:scale-105 ${
                            isSelected
                              ? "bg-[#111310] text-[#D2F832]"
                              : "bg-[#111310] text-white hover:bg-black"
                          }`}
                          title="Open workspace"
                        >
                          <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span className="sr-only">Open</span>
                        </Link>
                      </div>
                    </div>
                  );
                })}

                {/* Inline Add Project Row */}
                <button
                  type="button"
                  onClick={() => setIsCreating(true)}
                  className="w-full py-3 rounded-2xl border border-dashed border-[#DDD9CF] hover:border-[#111310] hover:bg-white/50 text-[#8C887E] hover:text-[#111310] flex items-center justify-center gap-2 text-xs font-medium transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Create new workspace</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Right Detail Spread Area (40%) matching Reference 03 */}
        {selectedProject ? (
          <div className="w-full lg:w-[320px] xl:w-[390px] bg-[#F5F1E8] p-5 sm:p-6 lg:p-7 overflow-y-auto flex flex-col justify-between shrink-0 space-y-6">
            <div className="space-y-6">
              {/* Framed Studio Room Pixel Art Card */}
              <div className="rounded-2xl overflow-hidden border border-[#DDD9CF] aspect-[4/3] bg-[#0E1017] shadow-sm relative group">
                <img
                  src="/assets/office_room_pixel_art.png"
                  alt="Daftar Living Office"
                  className="w-full h-full object-cover pixelated"
                />
                <div className="absolute top-3 right-3 px-2 py-0.5 rounded bg-black/60 backdrop-blur-xs text-[9px] font-mono text-white tracking-widest uppercase">
                  MAKE IT REAL
                </div>
              </div>

              {/* Selected Metadata Title */}
              <div className="space-y-2">
                <div className="text-[11px] font-mono text-[#8C887E] uppercase tracking-wider">
                  SELECTED / {selectedIndex.toString().padStart(2, "0")}
                </div>
                <h2
                  className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-[#111310] break-words"
                  title={selectedProject.name}
                >
                  {selectedProject.name}
                </h2>
                <p className="text-xs text-[#6E6B63] leading-relaxed">
                  {selectedProject.description ||
                    "The core multi-agent AI engineering platform. Workspace with planning, coding and real human control."}
                </p>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    selectProject(selectedProject.id);
                    navigate(
                      previewMode
                        ? `/app/projects/${selectedProject.id}?preview=true`
                        : `/app/projects/${selectedProject.id}`
                    );
                  }}
                  className="flex-1 py-2.5 px-4 rounded-xl bg-[#D2F832] hover:bg-[#C2E822] text-[#111310] font-bold text-xs flex items-center justify-center gap-2 transition-all shadow-sm active:scale-98"
                >
                  <span>Open workspace</span>
                  <ArrowRight className="w-3.5 h-3.5 stroke-[2.5]" />
                </button>
              </div>

              {/* Metadata Specs Table */}
              <div className="rounded-2xl bg-white/60 border border-[#DDD9CF] p-4 space-y-2.5 text-xs font-mono">
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E] text-[10px] uppercase">CREATED</span>
                  <span className="text-[#111310] font-medium">
                    {formatDate(selectedProject.created_at)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E] text-[10px] uppercase">UPDATED</span>
                  <span className="text-[#111310] font-medium">
                    {formatDate(selectedProject.updated_at || selectedProject.created_at)}
                  </span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E] text-[10px] uppercase">ID</span>
                  <button
                    type="button"
                    onClick={handleCopyId}
                    className="flex items-center gap-1 text-[#111310] hover:text-black font-semibold"
                    title="Click to copy full ID"
                  >
                    <span>{selectedProject.id.slice(0, 8)}...</span>
                    {copiedId ? (
                      <Check className="w-3 h-3 text-[#2BB864]" />
                    ) : (
                      <Copy className="w-3 h-3 text-[#8C887E]" />
                    )}
                  </button>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E] text-[10px] uppercase">ROSTER</span>
                  <span className="text-[#111310] font-medium">4 agents</span>
                </div>
                <div className="flex items-center justify-between py-1 border-b border-[#DDD9CF]/60">
                  <span className="text-[#8C887E] text-[10px] uppercase">TYPE</span>
                  <span className="text-[#111310] font-medium">Workspace</span>
                </div>
                <div className="flex items-center justify-between py-1">
                  <span className="text-[#8C887E] text-[10px] uppercase">PATH</span>
                  <span className="text-[#111310] font-mono text-[11px] truncate max-w-[150px]">
                    /projects/{selectedProject.name.toLowerCase().replace(/\s+/g, "-")}
                  </span>
                </div>
              </div>
            </div>

            {/* Notes Section matching Reference 03 */}
            <div className="rounded-2xl bg-[#ECE7DC] border border-[#DDD9CF] p-4 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-mono text-[#8C887E] uppercase">NOTES</span>
                <button
                  type="button"
                  onClick={() => setIsEditingNotes(!isEditingNotes)}
                  className="text-xs text-[#6E6B63] hover:text-[#111310] flex items-center gap-1"
                >
                  <Edit2 className="w-3 h-3" />
                  <span>{isEditingNotes ? "Done" : "Edit"}</span>
                </button>
              </div>

              {isEditingNotes ? (
                <textarea
                  value={notes[selectedProject.id] ?? ""}
                  onChange={(e) =>
                    setNotes((prev) => ({ ...prev, [selectedProject.id]: e.target.value }))
                  }
                  placeholder="Add workspace notes or guidelines..."
                  className="w-full h-20 p-2 text-xs bg-white border border-[#DDD9CF] rounded-lg focus:outline-none focus:border-[#111310] font-sans resize-none"
                />
              ) : (
                <p className="text-xs text-[#6E6B63] leading-relaxed">
                  {notes[selectedProject.id] ||
                    "Main development workspace for Daftar. Includes runtime, frontend, backend and design system. Used for ongoing development and experimentation."}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="w-full lg:w-[320px] xl:w-[390px] bg-[#F5F1E8] p-8 flex items-center justify-center text-xs text-[#8C887E] font-mono">
            Select a workspace to view details
          </div>
        )}
      </div>

      {/* New Project Modal */}
      {isCreating && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/60 backdrop-blur-xs"
            onClick={() => !submitting && setIsCreating(false)}
          />
          <div className="relative bg-[#F5F1E8] border border-[#DDD9CF] rounded-2xl w-full max-w-md p-6 shadow-2xl space-y-5 text-[#111310]">
            <div className="flex items-center justify-between">
              <h2 className="font-serif text-2xl font-bold tracking-tight">Initialize Engineering Project</h2>
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                disabled={submitting}
                className="p-1.5 rounded-lg text-[#8C887E] hover:text-[#111310]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label htmlFor="workspace-name-input" className="block text-xs font-mono font-bold uppercase text-[#6E6B63] mb-1.5">
                  Workspace Name
                </label>
                <input
                  id="workspace-name-input"
                  type="text"
                  autoFocus
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. distributed-task-queue"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white border border-[#DDD9CF] text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310]"
                />
              </div>

              <div>
                <label htmlFor="workspace-desc-input" className="block text-xs font-mono font-bold uppercase text-[#6E6B63] mb-1.5">
                  Description (Optional)
                </label>
                <textarea
                  id="workspace-desc-input"
                  rows={3}
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="What is this workspace building?"
                  className="w-full px-3.5 py-2 rounded-xl bg-white border border-[#DDD9CF] text-xs text-[#111310] placeholder-[#8C887E] focus:outline-none focus:border-[#111310] resize-none"
                />
              </div>

              <div className="pt-2 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  disabled={submitting}
                  className="px-4 py-2 rounded-xl border border-[#DDD9CF] text-xs font-medium text-[#6E6B63] hover:text-[#111310] hover:bg-[#EAE5D9]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting || !name.trim()}
                  className="px-4 py-2 rounded-xl bg-[#D2F832] hover:bg-[#C2E822] disabled:opacity-50 text-[#111310] font-bold text-xs shadow-sm transition-all flex items-center gap-1.5"
                >
                  {submitting && (
                    <span className="w-3 h-3 border-2 border-black border-t-transparent rounded-full animate-spin" />
                  )}
                  <span>Initialize Project</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

export default ProjectsPage;

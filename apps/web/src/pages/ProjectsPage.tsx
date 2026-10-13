import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, Search, ArrowRight, AlertCircle } from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const { projects, createProject, selectProject, isBackendAvailable, previewMode, enablePreviewMode } = useProjects();

  const [search, setSearch] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    setSubmitting(true);
    try {
      const proj = await createProject(name.trim(), desc.trim() || undefined);
      setName("");
      setDesc("");
      setIsCreating(false);
      navigate(`/app/projects/${proj.id}`);
    } finally {
      setSubmitting(false);
    }
  };

  const filteredProjects = projects.filter((p) =>
    p.name.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="p-6 md:p-8 max-w-6xl mx-auto w-full space-y-8 font-sans">
      {/* Top Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-workspace-border">
        <div>
          <h1 className="font-display text-3xl font-black text-workspace-text tracking-tight">
            Projects
          </h1>
          <p className="text-xs text-workspace-muted mt-1">
            Your multi-agent AI engineering workspaces.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="btn-neo bg-brand-accent text-brand-ink text-xs px-4 py-2 uppercase font-bold tracking-wider flex items-center gap-1.5"
        >
          <Plus className="w-4 h-4 stroke-[3]" />
          <span>New Project</span>
        </button>
      </div>

      {/* Backend Status Notice if Offline */}
      {!isBackendAvailable && !previewMode && (
        <div className="p-4 border border-amber-800/60 bg-amber-950/20 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0" />
            <span>Local backend is offline on http://localhost:8000. Start PostgreSQL & FastAPI to sync real projects.</span>
          </div>
          <button
            type="button"
            onClick={enablePreviewMode}
            className="btn-neo bg-amber-400 text-black text-xs px-3 py-1 font-mono uppercase"
          >
            Explore with Sample Projects
          </button>
        </div>
      )}

      {/* Search and Filters Bar */}
      <div className="flex items-center gap-3">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-workspace-muted absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search projects..."
            className="w-full pl-9 pr-3 py-2 bg-workspace-surface border border-workspace-border text-xs text-workspace-text placeholder:text-workspace-muted focus:outline-none focus:border-brand-accent transition-colors"
          />
        </div>
      </div>

      {/* Quick Create Dialog */}
      {isCreating && (
        <div className="p-6 border-2 border-brand-accent bg-workspace-surface shadow-neo space-y-4">
          <h2 className="font-display font-bold text-sm text-workspace-text uppercase">
            Initialize New Engineering Project
          </h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-workspace-muted mb-1">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. distributed-task-queue"
                  className="w-full p-2.5 bg-workspace-bg border border-workspace-border text-xs text-workspace-text placeholder:text-workspace-muted focus:outline-none focus:border-brand-accent"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-workspace-muted mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Goals and scope for this repository..."
                  className="w-full p-2.5 bg-workspace-bg border border-workspace-border text-xs text-workspace-text placeholder:text-workspace-muted focus:outline-none focus:border-brand-accent"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 py-1.5 text-xs text-workspace-muted hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="btn-neo bg-brand-accent text-brand-ink text-xs px-4 py-1.5 uppercase font-bold disabled:opacity-50"
              >
                {submitting ? "Creating..." : "Create Project"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Projects Grid */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {filteredProjects.map((proj) => (
          <div
            key={proj.id}
            className="border border-workspace-border bg-workspace-surface p-5 flex flex-col justify-between space-y-4 hover:border-zinc-500 transition-colors group"
          >
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-display font-bold text-base text-workspace-text group-hover:text-brand-accent transition-colors">
                  {proj.name}
                </span>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 border border-zinc-700">
                  Active
                </span>
              </div>

              <p className="text-xs text-workspace-muted leading-relaxed line-clamp-2">
                {proj.description || "The core multi-agent AI engineering platform workspace."}
              </p>
            </div>

            {/* Project metadata & agent avatars */}
            <div className="pt-3 border-t border-workspace-border space-y-3">
              <div className="flex items-center justify-between text-[11px] font-mono text-workspace-muted">
                <div className="flex items-center gap-1.5">
                  <span className="text-sm">👔</span>
                  <span className="text-sm">📋</span>
                  <span className="text-sm">💻</span>
                  <span className="text-sm">🔍</span>
                </div>
                <span>4 agents</span>
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-[10px] font-mono text-workspace-muted">
                  Updated recently
                </span>

                <Link
                  to={`/app/projects/${proj.id}`}
                  onClick={() => selectProject(proj.id)}
                  className="btn-neo bg-workspace-card text-workspace-text group-hover:bg-brand-accent group-hover:text-brand-ink text-xs px-3 py-1 flex items-center gap-1.5"
                >
                  <span>Open</span>
                  <ArrowRight className="w-3 h-3" />
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

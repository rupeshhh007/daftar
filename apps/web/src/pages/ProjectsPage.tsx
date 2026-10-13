import React, { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Plus, FolderGit2, ArrowRight, Building2, Bot } from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const ProjectsPage: React.FC = () => {
  const navigate = useNavigate();
  const { projects, createProject, selectProject } = useProjects();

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

  return (
    <div className="p-8 max-w-5xl mx-auto space-y-8 font-sans">
      <div className="flex items-center justify-between pb-6 border-b border-graphite-800">
        <div>
          <h1 className="text-2xl font-bold text-offwhite tracking-tight">Daftar Workspaces</h1>
          <p className="text-xs text-offwhite-muted mt-1">
            Select a project or create a new workspace to begin multi-agent mission planning.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="px-4 py-2 rounded-lg bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 font-semibold text-xs transition-colors flex items-center gap-1.5 shadow-sm shadow-accent-lime/10"
        >
          <Plus className="w-4 h-4" />
          <span>New Project</span>
        </button>
      </div>

      {isCreating && (
        <div className="p-6 rounded-xl bg-graphite-900 border border-graphite-750 shadow-xl space-y-4">
          <h2 className="text-sm font-semibold text-offwhite">Initialize New Engineering Project</h2>
          <form onSubmit={handleCreate} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-mono text-offwhite-muted mb-1">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Distributed Task Queue"
                  className="w-full px-3.5 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-accent-lime"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-offwhite-muted mb-1">
                  Description
                </label>
                <input
                  type="text"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                  placeholder="Goals and scope for this repository..."
                  className="w-full px-3.5 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-accent-lime"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsCreating(false)}
                className="px-3 py-1.5 text-xs text-offwhite-muted hover:text-offwhite"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting || !name.trim()}
                className="px-4 py-2 rounded-lg bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 font-semibold text-xs disabled:opacity-50"
              >
                {submitting ? "Initializing..." : "Create Project"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Projects Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {projects.map((proj) => (
          <div
            key={proj.id}
            className="p-6 rounded-xl bg-graphite-900 border border-graphite-800 hover:border-graphite-700 transition-all flex flex-col justify-between space-y-4 group"
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <div className="flex items-center gap-2">
                  <FolderGit2 className="w-4 h-4 text-accent-lime" />
                  <h3 className="text-base font-semibold text-offwhite group-hover:text-accent-lime transition-colors">
                    {proj.name}
                  </h3>
                </div>
                <span className="text-[10px] font-mono text-offwhite-subtle">
                  ID: {proj.id.slice(0, 8)}
                </span>
              </div>

              <p className="text-xs text-offwhite-muted leading-relaxed">
                {proj.description || "No description provided."}
              </p>
            </div>

            <div className="pt-4 border-t border-graphite-800 flex items-center justify-between">
              <span className="text-[11px] font-mono text-offwhite-subtle flex items-center gap-1">
                <Bot className="w-3.5 h-3.5" />
                <span>4 AI Agents Configured</span>
              </span>

              <div className="flex items-center gap-2">
                <Link
                  to={`/app/projects/${proj.id}/office`}
                  className="px-2.5 py-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-750 text-offwhite-dim hover:text-offwhite text-xs font-mono flex items-center gap-1 transition-colors"
                  title="Open Living Office"
                >
                  <Building2 className="w-3.5 h-3.5 text-accent-lime" />
                  <span>Office</span>
                </Link>

                <Link
                  to={`/app/projects/${proj.id}`}
                  onClick={() => selectProject(proj.id)}
                  className="px-3 py-1.5 rounded-lg bg-graphite-800 hover:bg-graphite-750 text-offwhite text-xs font-medium flex items-center gap-1.5 transition-colors"
                >
                  <span>Dashboard</span>
                  <ArrowRight className="w-3 h-3 text-accent-lime" />
                </Link>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

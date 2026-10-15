import React, { useState } from "react";
import { FolderGit2, Plus, ChevronDown } from "lucide-react";
import { useProjects } from "../context/ProjectContext";

export const ProjectSwitcher: React.FC = () => {
  const { projects, currentProject, selectProject, createProject } = useProjects();
  const [isOpen, setIsOpen] = useState(false);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState("");
  const [newDesc, setNewDesc] = useState("");

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await createProject(newName.trim(), newDesc.trim() || undefined);
    setNewName("");
    setNewDesc("");
    setShowCreateModal(false);
    setIsOpen(false);
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-graphite-900 hover:bg-graphite-850 border border-graphite-750 text-xs font-medium text-offwhite transition-colors"
      >
        <FolderGit2 className="w-3.5 h-3.5 text-accent-lime shrink-0" />
        <span className="truncate max-w-[150px]">
          {currentProject ? currentProject.name : "Select Project"}
        </span>
        <ChevronDown className="w-3 h-3 text-offwhite-subtle ml-0.5" />
      </button>

      {isOpen && (
        <>
          <div
            className="fixed inset-0 z-40"
            onClick={() => setIsOpen(false)}
          />
          <div className="absolute left-0 mt-2 w-56 rounded-xl bg-graphite-900 border border-graphite-750 shadow-2xl z-50 py-1.5 animate-in fade-in duration-100">
            <div className="px-3 py-1 text-[10px] font-mono uppercase tracking-wider text-offwhite-subtle">
              Switch Project
            </div>
            <div className="max-h-48 overflow-y-auto py-1">
              {projects.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    selectProject(p.id);
                    setIsOpen(false);
                  }}
                  className={`w-full text-left px-3 py-2 text-xs flex items-center justify-between transition-colors ${
                    currentProject?.id === p.id
                      ? "bg-accent-lime/10 text-accent-lime font-medium"
                      : "text-offwhite-dim hover:bg-graphite-800"
                  }`}
                >
                  <span className="truncate">{p.name}</span>
                </button>
              ))}
            </div>

            <div className="border-t border-graphite-750 pt-1 mt-1">
              <button
                type="button"
                onClick={() => {
                  setShowCreateModal(true);
                  setIsOpen(false);
                }}
                className="w-full text-left px-3 py-1.5 text-xs text-accent-lime hover:bg-graphite-800 flex items-center gap-1.5 transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create Project...</span>
              </button>
            </div>
          </div>
        </>
      )}

      {/* Quick Create Dialog */}
      {showCreateModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-graphite-900 border border-graphite-700 rounded-xl p-5 w-full max-w-sm shadow-2xl">
            <h3 className="text-sm font-semibold text-offwhite mb-3">Create New Project</h3>
            <form onSubmit={handleCreate} className="space-y-3">
              <div>
                <label className="block text-xs font-mono text-offwhite-muted mb-1">
                  Project Name
                </label>
                <input
                  type="text"
                  required
                  value={newName}
                  onChange={(e) => setNewName(e.target.value)}
                  placeholder="e.g. Distributed Task Queue"
                  className="w-full px-3 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-accent-lime"
                />
              </div>

              <div>
                <label className="block text-xs font-mono text-offwhite-muted mb-1">
                  Description (Optional)
                </label>
                <textarea
                  rows={2}
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  placeholder="Short summary of project goals..."
                  className="w-full px-3 py-2 rounded-lg bg-graphite-850 border border-graphite-700 text-offwhite text-xs placeholder:text-offwhite-subtle focus:outline-none focus:border-accent-lime resize-none"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  className="px-3 py-1.5 text-xs text-offwhite-muted hover:text-offwhite"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newName.trim()}
                  className="px-3.5 py-1.5 bg-accent-lime hover:bg-accent-lime-hover text-graphite-950 text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  Create
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};

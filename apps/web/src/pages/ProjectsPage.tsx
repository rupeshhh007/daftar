import { StudioSelect } from "../components/StudioSelect";
import { SearchField } from "../components/SearchField";
import React, { useState, useMemo, useEffect, useRef } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  ArrowRight,
  ArrowUpRight,
  Folder,
  X,
  AlertCircle,
} from "lucide-react";
import { useProjects } from "../context/ProjectContext";
import { FIXTURE_PROJECT_METADATA } from "../fixtures/contractFixtures";
import type { ProjectResponse } from "../types";

export type ProjectStatusType =
  | "workspace"
  | "active"
  | "planning"
  | "completed"
  | "on_hold";
export function getProjectStatus(
  project: ProjectResponse,
  previewMode: boolean,
): { label: string; type: ProjectStatusType } {
  if (previewMode && FIXTURE_PROJECT_METADATA[project.id])
    return {
      label: FIXTURE_PROJECT_METADATA[project.id].label,
      type: FIXTURE_PROJECT_METADATA[project.id].status,
    };
  return { label: "Workspace", type: "workspace" };
}
export function getProjectRoles(
  project: ProjectResponse,
  previewMode: boolean,
): Array<"MANAGER" | "PRODUCT_MANAGER" | "ENGINEER" | "REVIEWER"> {
  if (previewMode && FIXTURE_PROJECT_METADATA[project.id])
    return FIXTURE_PROJECT_METADATA[project.id].roles;
  return ["MANAGER", "PRODUCT_MANAGER", "ENGINEER", "REVIEWER"];
}

export const ProjectsPage: React.FC = () => {
  const {
    projects,
    createProject,
    selectProject,
    currentProject,
    isBackendAvailable,
    previewMode,
    enablePreviewMode,
    disablePreviewMode,
    isLoading,
  } = useProjects();
  const navigate = useNavigate();
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<"recent" | "name">("recent");
  const [filter, setFilter] = useState<"all" | ProjectStatusType>("all");
  const [creating, setCreating] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const createButton = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (creating) {
      dialog.current?.showModal();
      nameInput.current?.focus();
    } else if (dialog.current?.open) dialog.current.close();
  }, [creating]);
  useEffect(() => {
    if (!previewMode) setFilter("all");
  }, [previewMode]);
  const filtered = useMemo(
    () =>
      [...projects]
        .sort((a, b) =>
          sort === "name"
            ? a.name.localeCompare(b.name) || a.id.localeCompare(b.id)
            : (Date.parse(b.updated_at || b.created_at) || 0) -
                (Date.parse(a.updated_at || a.created_at) || 0) ||
              a.id.localeCompare(b.id),
        )
        .filter(
          (p) =>
            `${p.name} ${p.description || ""}`
              .toLowerCase()
              .includes(search.toLowerCase()) &&
            (filter === "all" ||
              getProjectStatus(p, previewMode).type === filter),
        ),
    [projects, search, filter, previewMode, sort],
  );
  const projectPath = (id: string) =>
    `/app/projects/${id}${previewMode ? "?preview=true" : ""}`;
  const close = () => {
    if (!submitting) {
      setCreating(false);
      createButton.current?.focus();
    }
  };
  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const project = await createProject(
        name.trim(),
        description.trim() || undefined,
      );
      setCreating(false);
      setName("");
      setDescription("");
      navigate(projectPath(project.id));
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't create project. Try again.",
      );
    } finally {
      setSubmitting(false);
    }
  };
  const officeProject = currentProject || projects[0];
  return (
    <div className="projects-workspace">
      <div className="archive-masthead">
        <header className="workspace-heading">
          <h1>Projects</h1>
          <button
            ref={createButton}
            type="button"
            className="studio-button button-blue"
            onClick={() => {
              setError(null);
              setCreating(true);
            }}
          >
            <Plus size={18} />
            New project
          </button>
        </header>
        <img
          src="/assets/studio/project-archive.webp"
          alt=""
          className="archive-illustration"
        />
      </div>
      {previewMode ? (
        <div className="workspace-notice" role="status">
          <span>Sample projects</span>
          <button type="button" onClick={disablePreviewMode}>
            Exit preview <X size={14} />
          </button>
        </div>
      ) : !isBackendAvailable && !isLoading ? (
        <div className="workspace-notice" role="status">
          <span>
            <AlertCircle size={16} />
            Backend offline
          </span>
          <button
            type="button"
            onClick={enablePreviewMode}
            aria-label="Explore with Sample Projects"
          >
            Explore sample projects <ArrowRight size={15} />
          </button>
        </div>
      ) : null}
      <div className="projects-toolbar">
        <SearchField id="projects-search-input" className="project-search" label="Search projects" value={search} onChange={setSearch} />
        <div className="project-filters" aria-label="Filter projects">
          {(
            [
              { id: "all", label: "All" },
              ...(previewMode
                ? [
                    { id: "active", label: "Active" },
                    { id: "planning", label: "Planning" },
                    { id: "completed", label: "Completed" },
                    { id: "on_hold", label: "On Hold" },
                  ]
                : []),
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id as "all" | ProjectStatusType)}
            >
              {tab.label}
            </button>
          ))}
        </div>
        <div className="archive-actions">
          <StudioSelect
            aria-label="Sort projects"
            value={sort}
            onValueChange={(value) =>
              setSort(value as "recent" | "name")
            }
          >
            <option value="recent">Recent first</option>
            <option value="name">A–Z</option>
          </StudioSelect>
          {officeProject && (
            <Link
              to={`/app/projects/${officeProject.id}/office${previewMode ? "?preview=true" : ""}`}
              className="archive-office-link"
              aria-label="Open Office"
            >
              Office
              <ArrowUpRight size={17} />
            </Link>
          )}
        </div>
      </div>
      <div className="project-list" aria-label="Projects">
        {isLoading ? (
          <div className="project-empty" role="status">
            Loading projects…
          </div>
        ) : filtered.length ? (
          filtered.map((project, i) => {
            const status = getProjectStatus(project, previewMode);
            return (
              <Link
                key={project.id}
                to={projectPath(project.id)}
                onClick={() => void selectProject(project.id)}
                className="project-row"
                aria-label={`Open workspace ${project.name}`}
              >
                <Folder
                  className={`project-folder folder-${i % 3}`}
                  size={35}
                  strokeWidth={1.5}
                />
                <div className="project-row-title">
                  <h2>{project.name}</h2>
                  {project.description && <p>{project.description}</p>}
                </div>
                <time dateTime={project.updated_at || project.created_at}>
                  {new Date(
                    project.updated_at || project.created_at,
                  ).toLocaleDateString("en-GB", {
                    day: "numeric",
                    month: "short",
                  })}
                </time>
                <span className={`project-status status-${status.type}`}>
                  {status.label}
                </span>
                <ArrowRight size={21} className="project-row-arrow" />
              </Link>
            );
          })
        ) : (
          <div className="project-empty">
            <Folder size={36} strokeWidth={1.3} />
            <h2>
              {search || filter !== "all"
                ? "No matching projects"
                : "Your first project"}
            </h2>
            {search || filter !== "all" ? (
              <button
                className="studio-button"
                type="button"
                onClick={() => {
                  setSearch("");
                  setFilter("all");
                }}
              >
                Clear filters
              </button>
            ) : (
              <button
                className="studio-button button-yellow"
                type="button"
                onClick={() => setCreating(true)}
              >
                <Plus size={17} />
                Create project
              </button>
            )}
          </div>
        )}
      </div>
      <dialog
        ref={dialog}
        className="studio-dialog"
        aria-labelledby="new-project-title"
        onCancel={(e) => {
          e.preventDefault();
          close();
        }}
        onClick={(e) => {
          if (e.target === e.currentTarget) close();
        }}
      >
        <form onSubmit={submit}>
          <div className="dialog-heading">
            <h2 id="new-project-title">New project</h2>
            <button
              type="button"
              className="icon-button"
              aria-label="Close new project"
              disabled={submitting}
              onClick={close}
            >
              <X size={21} />
            </button>
          </div>
          <label htmlFor="workspace-name-input">Name</label>
          <input
            ref={nameInput}
            id="workspace-name-input"
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Project name"
            disabled={submitting}
          />
          <label htmlFor="workspace-desc-input">
            Description <span>(optional)</span>
          </label>
          <textarea
            id="workspace-desc-input"
            rows={3}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={submitting}
          />
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              className="studio-button"
              disabled={submitting}
              onClick={close}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="studio-button button-blue"
              disabled={submitting || !name.trim()}
            >
              {submitting ? "Creating…" : "Create project"}
              <ArrowRight size={17} />
            </button>
          </div>
        </form>
      </dialog>
    </div>
  );
};
export default ProjectsPage;

import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { useInRouterContext, useSearchParams } from "react-router-dom";
import { api } from "../api/client";
import {
  FIXTURE_AGENTS,
  FIXTURE_PROJECT,
  FIXTURE_PROJECTS,
} from "../fixtures/contractFixtures";
import type { AgentResponse, ProjectResponse } from "../types";

interface ProjectContextValue {
  projects: ProjectResponse[];
  currentProject: ProjectResponse | null;
  agents: AgentResponse[];
  isLoading: boolean;
  error: string | null;
  isBackendAvailable: boolean;
  previewMode: boolean;
  refreshProjects: () => Promise<void>;
  selectProject: (id: string) => Promise<void>;
  createProject: (name: string, description?: string) => Promise<ProjectResponse>;
  enablePreviewMode: () => void;
  disablePreviewMode: () => void;
  togglePreviewMode: () => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

interface ProjectProviderCoreProps {
  children: React.ReactNode;
  initialPreview?: boolean;
  onEnablePreview?: () => void;
  onDisablePreview?: () => void;
}

const ProjectProviderCore: React.FC<ProjectProviderCoreProps> = ({
  children,
  initialPreview,
  onEnablePreview,
  onDisablePreview,
}) => {
  const [projects, setProjects] = useState<ProjectResponse[]>([]);
  const [currentProject, setCurrentProject] = useState<ProjectResponse | null>(null);
  const [agents, setAgents] = useState<AgentResponse[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isBackendAvailable, setIsBackendAvailable] = useState<boolean>(false);
  const isPreviewParam =
    initialPreview !== undefined
      ? initialPreview
      : typeof window !== "undefined" &&
        new URLSearchParams(window.location.search).get("preview") === "true";
  const [previewMode, setPreviewMode] = useState<boolean>(isPreviewParam);
  const prevInitialPreviewRef = React.useRef<boolean | undefined>(initialPreview);

  const loadProjects = useCallback(async (forcedPreview?: boolean) => {
    setIsLoading(true);
    setError(null);

    const isPreview =
      forcedPreview !== undefined
        ? forcedPreview
        : previewMode ||
          (typeof window !== "undefined" &&
            new URLSearchParams(window.location.search).get("preview") === "true");

    if (isPreview) {
      setProjects((prev) => (prev.length > 0 ? prev : FIXTURE_PROJECTS));
      setCurrentProject((prev) => prev || FIXTURE_PROJECTS[0]);
      setAgents(FIXTURE_AGENTS);
      setIsLoading(false);
      return;
    }

    try {
      // Check backend health
      await api.health();
      setIsBackendAvailable(true);

      const res = await api.listProjects();
      const items = res?.items || (Array.isArray(res) ? res : []);
      setProjects(items);

      if (items.length > 0 && !currentProject) {
        setCurrentProject(items[0]);
        const agentsRes = await api.getAgents(items[0].id);
        setAgents(agentsRes?.agents || []);
      }
    } catch (err) {
      console.warn("Backend unavailable or returned error:", err);
      setIsBackendAvailable(false);
      setError("Local backend server is offline or unreachable on http://localhost:8000.");
      // IMPORTANT: Strictly avoid silent fallback to fake data!
      // Live state remains empty unless user explicitly enables preview mode.
      setProjects([]);
      setCurrentProject(null);
      setAgents([]);
    } finally {
      setIsLoading(false);
    }
  }, [currentProject, previewMode]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  // Synchronize when router searchParams change externally (e.g. browser navigation or route change)
  useEffect(() => {
    if (initialPreview !== undefined && prevInitialPreviewRef.current !== initialPreview) {
      prevInitialPreviewRef.current = initialPreview;
      if (initialPreview) {
        setPreviewMode(true);
        setProjects(FIXTURE_PROJECTS);
        setCurrentProject(FIXTURE_PROJECTS[0]);
        setAgents(FIXTURE_AGENTS);
        setError(null);
      } else {
        setPreviewMode(false);
        setProjects([]);
        setCurrentProject(null);
        setAgents([]);
        loadProjects(false);
      }
    }
  }, [initialPreview, loadProjects]);

  const selectProject = useCallback(async (id: string) => {
    if (previewMode) {
      const found = projects.find((p) => p.id === id) || FIXTURE_PROJECTS.find((p) => p.id === id);
      if (found) {
        setCurrentProject(found);
        setAgents(FIXTURE_AGENTS);
        return;
      }
    }

    try {
      setIsLoading(true);
      setError(null);
      const detail = await api.getProject(id);
      setCurrentProject(detail.project);
      setAgents(detail.agents);
    } catch (err) {
      setError(`Failed to select project: ${(err as Error).message}`);
    } finally {
      setIsLoading(false);
    }
  }, [previewMode]);

  const createProject = useCallback(async (name: string, description?: string) => {
    if (previewMode) {
      const mockProj: ProjectResponse = {
        id: crypto.randomUUID(),
        workspace_id: FIXTURE_PROJECT.workspace_id,
        name,
        description: description || null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      };
      setProjects((prev) => [...prev, mockProj]);
      setCurrentProject(mockProj);
      setAgents(FIXTURE_AGENTS);
      return mockProj;
    }

    const created = await api.createProject({ name, description });
    setProjects((prev) => [...prev, created]);
    setCurrentProject(created);

    // Fetch newly initialized agents for this project
    const agentsRes = await api.getAgents(created.id);
    setAgents(agentsRes.agents);

    return created;
  }, [previewMode]);

  const enablePreviewMode = useCallback(() => {
    prevInitialPreviewRef.current = true;
    if (onEnablePreview) {
      onEnablePreview();
    }
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.get("preview") !== "true") {
          url.searchParams.set("preview", "true");
          window.history.replaceState(
            {},
            "",
            url.pathname + (url.search ? url.search : "") + (url.hash ? url.hash : "")
          );
        }
      } catch {
        // Safe fallback in mocked test runners
      }
    }
    setPreviewMode(true);
    setProjects(FIXTURE_PROJECTS);
    setCurrentProject(FIXTURE_PROJECTS[0]);
    setAgents(FIXTURE_AGENTS);
    setError(null);
  }, [onEnablePreview]);

  const disablePreviewMode = useCallback(() => {
    prevInitialPreviewRef.current = false;
    if (onDisablePreview) {
      onDisablePreview();
    }
    if (typeof window !== "undefined") {
      try {
        const url = new URL(window.location.href);
        if (url.searchParams.has("preview") || url.searchParams.has("scenario")) {
          url.searchParams.delete("preview");
          url.searchParams.delete("scenario");
          window.history.replaceState(
            {},
            "",
            url.pathname + (url.search ? url.search : "") + (url.hash ? url.hash : "")
          );
        }
      } catch {
        // Safe fallback in mocked test runners
      }
    }
    setPreviewMode(false);
    setProjects([]);
    setCurrentProject(null);
    setAgents([]);
    loadProjects(false);
  }, [loadProjects, onDisablePreview]);

  const togglePreviewMode = useCallback(() => {
    if (previewMode) {
      disablePreviewMode();
    } else {
      enablePreviewMode();
    }
  }, [previewMode, enablePreviewMode, disablePreviewMode]);

  return (
    <ProjectContext.Provider
      value={{
        projects,
        currentProject,
        agents,
        isLoading,
        error,
        isBackendAvailable,
        previewMode,
        refreshProjects: loadProjects,
        selectProject,
        createProject,
        enablePreviewMode,
        disablePreviewMode,
        togglePreviewMode,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

const ProjectProviderWithRouter: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [searchParams, setSearchParams] = useSearchParams();
  const isPreview = searchParams.get("preview") === "true";

  const handleEnablePreview = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (prev.get("preview") === "true") return prev;
        const next = new URLSearchParams(prev);
        next.set("preview", "true");
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  const handleDisablePreview = useCallback(() => {
    setSearchParams(
      (prev) => {
        if (!prev.has("preview") && !prev.has("scenario")) return prev;
        const next = new URLSearchParams(prev);
        next.delete("preview");
        next.delete("scenario");
        return next;
      },
      { replace: true }
    );
  }, [setSearchParams]);

  return (
    <ProjectProviderCore
      initialPreview={isPreview}
      onEnablePreview={handleEnablePreview}
      onDisablePreview={handleDisablePreview}
    >
      {children}
    </ProjectProviderCore>
  );
};

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const inRouter = useInRouterContext();
  if (inRouter) {
    return <ProjectProviderWithRouter>{children}</ProjectProviderWithRouter>;
  }
  return <ProjectProviderCore>{children}</ProjectProviderCore>;
};

export const useProjects = (): ProjectContextValue => {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProjects must be used within ProjectProvider");
  return ctx;
};

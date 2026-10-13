import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { api } from "../api/client";
import {
  FIXTURE_AGENTS,
  FIXTURE_PROJECT,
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
  togglePreviewMode: () => void;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export const ProjectProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [projects, setProjects] = useState<ProjectResponse[]>([]);
  const [currentProject, setCurrentProject] = useState<ProjectResponse | null>(null);
  const [agents, setAgents] = useState<AgentResponse[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [isBackendAvailable, setIsBackendAvailable] = useState<boolean>(false);
  const [previewMode, setPreviewMode] = useState<boolean>(false);

  const loadProjects = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    try {
      // Check backend health
      await api.health();
      setIsBackendAvailable(true);

      const res = await api.listProjects();
      setProjects(res.items);

      if (res.items.length > 0 && !currentProject) {
        setCurrentProject(res.items[0]);
        const agentsRes = await api.getAgents(res.items[0].id);
        setAgents(agentsRes.agents);
      }
    } catch (err) {
      console.warn("Backend unavailable or returned error:", err);
      setIsBackendAvailable(false);
      // Auto-fallback to preview fixtures if no backend is running
      setProjects([FIXTURE_PROJECT]);
      setCurrentProject(FIXTURE_PROJECT);
      setAgents(FIXTURE_AGENTS);
      setPreviewMode(true);
    } finally {
      setIsLoading(false);
    }
  }, [currentProject]);

  useEffect(() => {
    loadProjects();
  }, [loadProjects]);

  const selectProject = useCallback(async (id: string) => {
    if (previewMode && id === FIXTURE_PROJECT.id) {
      setCurrentProject(FIXTURE_PROJECT);
      setAgents(FIXTURE_AGENTS);
      return;
    }

    try {
      setIsLoading(true);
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

  const togglePreviewMode = useCallback(() => {
    setPreviewMode((prev) => {
      const next = !prev;
      if (next) {
        setProjects([FIXTURE_PROJECT]);
        setCurrentProject(FIXTURE_PROJECT);
        setAgents(FIXTURE_AGENTS);
      } else {
        loadProjects();
      }
      return next;
    });
  }, [loadProjects]);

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
        togglePreviewMode,
      }}
    >
      {children}
    </ProjectContext.Provider>
  );
};

export const useProjects = (): ProjectContextValue => {
  const ctx = useContext(ProjectContext);
  if (!ctx) throw new Error("useProjects must be used within ProjectProvider");
  return ctx;
};

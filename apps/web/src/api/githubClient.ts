import type { components } from "@daftar/contracts";
import { teamRequest as request } from "./teamClient";
export type GitHubStatus = components["schemas"]["GitHubStatus"];
export type RepoLink = components["schemas"]["RepositoryLink"];
export type Repo = components["schemas"]["GitHubRepository"];
export type Installation = components["schemas"]["GitHubInstallation"];
export type Branch = components["schemas"]["GitHubBranch"];
export type Content = components["schemas"]["RepositoryContent"];
export const githubApi = {
  status: (workspace: string) =>
    request<GitHubStatus>(`/workspaces/${workspace}/github`),
  connect: (workspace: string, project?: string) =>
    request<components["schemas"]["GitHubAuthorization"]>(
      `/workspaces/${workspace}/github/connect`,
      "POST",
      { project_id: project || null },
    ),
  disconnect: (workspace: string) =>
    request<void>(`/workspaces/${workspace}/github`, "DELETE"),
  installations: (workspace: string, page = 1) =>
    request<components["schemas"]["GitHubInstallations"]>(
      `/workspaces/${workspace}/github/installations?page=${page}`,
    ),
  repositories: (workspace: string, installation: number, page = 1) =>
    request<components["schemas"]["GitHubRepositories"]>(
      `/workspaces/${workspace}/github/installations/${installation}/repositories?page=${page}`,
    ),
  repository: (project: string) =>
    request<components["schemas"]["ProjectRepositoryStatus"]>(
      `/projects/${project}/repository`,
    ),
  bind: (project: string, installation: number, repo: Repo) =>
    request<RepoLink>(`/projects/${project}/repository`, "POST", {
      installation_id: installation,
      repository_id: repo.id,
      full_name: repo.full_name,
    }),
  unbind: (project: string) =>
    request<void>(`/projects/${project}/repository`, "DELETE"),
  branches: (project: string, page = 1) =>
    request<components["schemas"]["GitHubBranches"]>(
      `/projects/${project}/repository/branches?page=${page}`,
    ),
  content: (project: string, branch: string, path = "", commit?: string) =>
    request<Content>(
      `/projects/${project}/repository/content?${new URLSearchParams({ branch, path, ...(commit ? { commit } : {}) })}`,
    ),
};

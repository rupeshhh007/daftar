import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";

export type ProjectTeam = components["schemas"]["ProjectTeamResponse"];
export const projectTeamApi = {
  get: (project: string) => teamRequest<ProjectTeam>(`/projects/${project}/team`),
  add: (project: string, user: string) => teamRequest<ProjectTeam>(`/projects/${project}/team/${user}`, "PUT"),
  remove: (project: string, user: string) => teamRequest<ProjectTeam>(`/projects/${project}/team/${user}`, "DELETE"),
};

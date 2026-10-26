import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type TeamBuild = components["schemas"]["TeamBuildResponse"];
export type TeamBuildCapability = components["schemas"]["TeamBuildCapability"];
export type TeamBuildSummary = components["schemas"]["TeamBuildSummary"];
export const teamBuildApi = {
  capability: (project: string) => teamRequest<TeamBuildCapability>(`/projects/${project}/build-capability`),
  list: (project: string) => teamRequest<components["schemas"]["TeamBuildList"]>(`/projects/${project}/builds`),
  create: (project: string, plan: string, key: string) => teamRequest<TeamBuild>(`/projects/${project}/builds`, "POST", { plan_id: plan, idempotency_key: key }),
  get: (id: string) => teamRequest<TeamBuild>(`/team-builds/${id}`),
  cancel: (id: string) => teamRequest<TeamBuild>(`/team-builds/${id}/cancel`, "POST"),
};

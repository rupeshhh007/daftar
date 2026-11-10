import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type TeamBuild = components["schemas"]["TeamBuildResponse"];
export type TeamBuildCapability = components["schemas"]["TeamBuildCapability"];
export type TeamBuildSummary = components["schemas"]["TeamBuildSummary"];
export type PlanTaskProgress = components["schemas"]["PlanTaskProgress"];
export type CriterionProgress = components["schemas"]["CriterionProgress"];
export const teamBuildApi = {
  progress: (plan: string) => teamRequest<PlanTaskProgress>(`/plans/${plan}/task-progress`),
  review: (build: string, task: string, index: number, payload: components["schemas"]["CriterionReviewRequest"]) => teamRequest<PlanTaskProgress>(`/team-builds/${build}/tasks/${task}/criteria/${index}`, "POST", payload),
  capability: (project: string) => teamRequest<TeamBuildCapability>(`/projects/${project}/build-capability`),
  list: (project: string) => teamRequest<components["schemas"]["TeamBuildList"]>(`/projects/${project}/builds`),
  create: (project: string, plan: string, key: string, provider_id = "chatgpt_plan") => teamRequest<TeamBuild>(`/projects/${project}/builds`, "POST", { plan_id: plan, idempotency_key: key, provider_id }),
  get: (id: string) => teamRequest<TeamBuild>(`/team-builds/${id}`),
  cancel: (id: string) => teamRequest<TeamBuild>(`/team-builds/${id}/cancel`, "POST"),
};

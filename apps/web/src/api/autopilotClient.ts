import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type Autopilot = components["schemas"]["AutopilotResponse"];
export type AutopilotStatus = components["schemas"]["AutopilotStatus"];
export const autopilotApi = {
  status: (plan: string) => teamRequest<AutopilotStatus>(`/plans/${plan}/autopilot`),
  start: (plan: string, key: string, max_attempts: number, provider_id = "chatgpt_plan", execution_backend: "vercel" | "local_docker" = "vercel", parallel_tasks = false) => teamRequest<Autopilot>(`/plans/${plan}/autopilot`, "POST", { idempotency_key: key, max_attempts, source_transfer_approved: true, provider_id, execution_backend, parallel_tasks }),
  resume: (build: string, key: string, max_attempts: number, provider_id: string, execution_backend: "vercel" | "local_docker", parallel_tasks: boolean) => teamRequest<Autopilot>(`/team-builds/${build}/resume`, "POST", { idempotency_key: key, max_attempts, source_transfer_approved: true, provider_id, execution_backend, parallel_tasks }),
  stop: (plan: string, id: string) => teamRequest<Autopilot>(`/plans/${plan}/autopilot/${id}/cancel`, "POST"),
  retryReview: (plan: string, id: string) => teamRequest<Autopilot>(`/plans/${plan}/autopilot/${id}/retry-review`, "POST"),
};

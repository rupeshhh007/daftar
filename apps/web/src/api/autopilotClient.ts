import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type Autopilot = components["schemas"]["AutopilotResponse"];
export type AutopilotStatus = components["schemas"]["AutopilotStatus"];
export const autopilotApi = {
  status: (plan: string) => teamRequest<AutopilotStatus>(`/plans/${plan}/autopilot`),
  start: (plan: string, key: string, max_attempts: number) => teamRequest<Autopilot>(`/plans/${plan}/autopilot`, "POST", { idempotency_key: key, max_attempts, source_transfer_approved: true }),
  stop: (plan: string, id: string) => teamRequest<Autopilot>(`/plans/${plan}/autopilot/${id}/cancel`, "POST"),
};

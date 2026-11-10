import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";

export type PlanCollaboration = components["schemas"]["PlanCollaboration"];
export type TaskAssignment = components["schemas"]["TaskAssignment"];
export type TaskComment = components["schemas"]["TaskCommentResponse"];
export const taskCollaborationApi = {
  plan: (id: string) => teamRequest<PlanCollaboration>(`/plans/${id}/collaboration`),
  assign: (id: string, assigned_user_id: string | null, expected_revision: number) => teamRequest<TaskAssignment>(`/tasks/${id}/assignment`, "POST", { assigned_user_id, expected_revision }),
  comments: (id: string, cursor?: string) => teamRequest<components["schemas"]["TaskCommentPage"]>(`/tasks/${id}/comments${cursor ? `?older_than=${encodeURIComponent(cursor)}` : ""}`),
  comment: (id: string, body: string, idempotency_key: string) => teamRequest<TaskComment>(`/tasks/${id}/comments`, "POST", { body, idempotency_key }),
};

import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";
export type AssistantChat = components["schemas"]["AssistantConversationDetail"];
export type AssistantChatSummary = components["schemas"]["AssistantConversationResponse"];
export type AssistantStatus = components["schemas"]["AssistantStatus"];
const root = (workspace: string) => `/workspaces/${workspace}/assistant`;
export const assistantApi = {
  status: (workspace: string) => teamRequest<AssistantStatus>(`${root(workspace)}/status`),
  list: (workspace: string) => teamRequest<components["schemas"]["AssistantConversations"]>(`${root(workspace)}/conversations`),
  create: (workspace: string, project_id: string | null, idempotency_key: string) => teamRequest<AssistantChat>(`${root(workspace)}/conversations`, "POST", { project_id, idempotency_key }),
  get: (workspace: string, conversation: string) => teamRequest<AssistantChat>(`${root(workspace)}/conversations/${conversation}`),
  send: (workspace: string, conversation: string, content: string, idempotency_key: string) => teamRequest<AssistantChat>(`${root(workspace)}/conversations/${conversation}/messages`, "POST", { content, idempotency_key }),
  cancel: (workspace: string, conversation: string, message: string) => teamRequest<AssistantChat>(`${root(workspace)}/conversations/${conversation}/messages/${message}/cancel`, "POST"),
};

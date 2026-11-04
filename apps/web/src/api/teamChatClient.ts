import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";

export type TeamMessage = components["schemas"]["WorkspaceChatMessageResponse"];
export type TeamMessagePage = components["schemas"]["WorkspaceChatMessagePage"];
export const teamChatApi = {
  messages: (workspace: string, cursor?: { after?: string; older_than?: string }) => {
    const query = new URLSearchParams();
    if (cursor?.after) query.set("after", cursor.after);
    if (cursor?.older_than) query.set("older_than", cursor.older_than);
    return teamRequest<TeamMessagePage>(`/workspaces/${workspace}/messages${query.size ? `?${query}` : ""}`);
  },
  send: (workspace: string, body: string, key: string) => teamRequest<TeamMessage>(`/workspaces/${workspace}/messages`, "POST", { body, idempotency_key: key }),
};

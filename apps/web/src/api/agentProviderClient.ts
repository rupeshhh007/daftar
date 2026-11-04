import type { components } from "@daftar/contracts";
import { teamRequest } from "./teamClient";

export type ProviderSettings = components["schemas"]["ProviderSettingsResponse"];
export type AgentProvider = components["schemas"]["AgentProviderResponse"];
export type ProviderAccount = components["schemas"]["ProviderAccountResponse"];
export const agentProviderApi = {
  get: (workspace: string) => teamRequest<ProviderSettings>(`/workspaces/${workspace}/agent-providers`),
  assign: (workspace: string, role: string, account: ProviderAccount, revision: number) =>
    teamRequest<ProviderSettings>(`/workspaces/${workspace}/agent-providers/${role}`, "PUT", {
      account_id: account.account_id, provider_id: account.provider_id, model: account.model,
      expected_revision: revision,
    }),
};

export const providerConnectionApi = {
  pair: (workspace: string) => teamRequest<components["schemas"]["PairingResponse"]>(`/workspaces/${workspace}/provider-pairing`, "POST"),
  disconnect: (workspace: string, account: string) => teamRequest<void>(`/workspaces/${workspace}/provider-accounts/${account}`, "DELETE"),
};

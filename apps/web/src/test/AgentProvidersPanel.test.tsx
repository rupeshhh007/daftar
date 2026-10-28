import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AgentProvidersPanel } from "../components/AgentProvidersPanel";
import { agentProviderApi, type ProviderSettings } from "../api/agentProviderClient";

const state = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ workspace: { id: "workspace", role: state.role } }) }));
const settings: ProviderSettings = {
  accounts: [
    { account_id: "account-a", provider_id: "chatgpt_plan", model: "model-a", label: "ChatGPT" },
    { account_id: "account-b", provider_id: "claude_subscription", model: "model-b", label: "Claude fixture" },
  ],
  agents: [{ role: "MANAGER", revision: 0, selection: { account_id: "account-a", provider_id: "chatgpt_plan", model: "model-a" } }],
};
beforeEach(() => { vi.restoreAllMocks(); state.role = "owner"; vi.spyOn(agentProviderApi, "get").mockResolvedValue(settings); });

it("loads actual account choices and persists a role assignment without launching work", async () => {
  const assign = vi.spyOn(agentProviderApi, "assign").mockResolvedValue({ ...settings, agents: [{ ...settings.agents[0], revision: 1, selection: settings.accounts[1] }] });
  render(<AgentProvidersPanel />);
  const select = await screen.findByRole("combobox", { name: "Manager account for future runs" });
  expect(assign).not.toHaveBeenCalled();
  fireEvent.click(select);
  fireEvent.click(screen.getByRole("option", { name: "Claude fixture · model-b" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith("workspace", "MANAGER", settings.accounts[1], 0));
  expect(select).toHaveTextContent("Claude fixture");
});

it("keeps owner controls unavailable to members", () => {
  state.role = "member";
  render(<AgentProvidersPanel />);
  expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  expect(agentProviderApi.get).not.toHaveBeenCalled();
});

it("retains the previous selection after a failed save", async () => {
  vi.spyOn(agentProviderApi, "assign").mockRejectedValue(new Error("Agent settings changed; refresh before saving"));
  render(<AgentProvidersPanel />);
  const select = await screen.findByRole("combobox", { name: "Manager account for future runs" });
  fireEvent.click(select);
  fireEvent.click(screen.getByRole("option", { name: "Claude fixture · model-b" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Agent settings changed");
  expect(select).toHaveTextContent("ChatGPT");
});

it("distinguishes ChatGPT and Codex on the same account and limits Codex to engineering", async () => {
  const codex = { ...settings.accounts[0], provider_id: "codex_chatgpt_plan" as const, label: "Codex" };
  const engineer = { ...settings.agents[0], role: "ENGINEER" as const };
  const withCodex = { ...settings, accounts: [settings.accounts[0], codex], agents: [settings.agents[0], engineer] };
  vi.mocked(agentProviderApi.get).mockResolvedValue(withCodex);
  const assign = vi.spyOn(agentProviderApi, "assign").mockResolvedValue(withCodex);
  render(<AgentProvidersPanel />);
  fireEvent.click(await screen.findByRole("combobox", { name: "Manager account for future runs" }));
  expect(screen.queryByRole("option", { name: "Codex · model-a" })).not.toBeInTheDocument();
  fireEvent.keyDown(screen.getByRole("combobox", { name: "Manager account for future runs" }), { key: "Escape" });
  fireEvent.click(screen.getByRole("combobox", { name: "Engineer account for future runs" }));
  fireEvent.click(screen.getByRole("option", { name: "Codex · model-a" }));
  await waitFor(() => expect(assign).toHaveBeenCalledWith("workspace", "ENGINEER", codex, 0));
});

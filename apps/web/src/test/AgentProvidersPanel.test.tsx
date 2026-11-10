import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { AgentProvidersPanel } from "../components/AgentProvidersPanel";
import { agentProviderApi, providerConnectionApi, type ProviderSettings } from "../api/agentProviderClient";

const state = vi.hoisted(() => ({ role: "owner" }));
vi.mock("../context/AuthContext", () => ({ useAuth: () => ({ workspace: { id: "workspace", role: state.role } }) }));
const settings: ProviderSettings = {
  hosted_connection_available: false,
  accounts: [
    { account_id: "account-a", provider_id: "chatgpt_plan", model: "model-a", label: "ChatGPT", managed: false },
    { account_id: "account-b", provider_id: "claude_subscription", model: "model-b", label: "Claude fixture", managed: false },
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

it("prepares a hosted connection only after the owner chooses to continue", async () => {
  vi.mocked(agentProviderApi.get).mockResolvedValue({ ...settings, hosted_connection_available: true });
  const pair = vi.spyOn(providerConnectionApi, "pair").mockResolvedValue({ code: "fixture-pairing-code", expires_at: "2099-11-04T12:00:00Z" });
  render(<AgentProvidersPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Connect ChatGPT" }));
  expect(pair).not.toHaveBeenCalled();
  expect(screen.getByRole("dialog", { name: "Connect ChatGPT" })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Prepare connection" }));
  expect(await screen.findByLabelText("Pairing code")).toHaveValue("fixture-pairing-code");
  expect(pair).toHaveBeenCalledWith("workspace");
  expect(screen.getByText(/connect-hosted-account.py/)).toHaveTextContent("--workspace-id workspace");
  fireEvent.click(screen.getByRole("button", { name: "Close connection setup" }));
  expect(screen.queryByLabelText("Pairing code")).not.toBeInTheDocument();
});

it("reports failed pairing without displaying an invented connection", async () => {
  vi.mocked(agentProviderApi.get).mockResolvedValue({ ...settings, hosted_connection_available: true });
  vi.spyOn(providerConnectionApi, "pair").mockRejectedValue(new Error("Protected storage unavailable"));
  render(<AgentProvidersPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Connect ChatGPT" }));
  fireEvent.click(screen.getByRole("button", { name: "Prepare connection" }));
  expect((await screen.findAllByRole("alert")).some(item => item.textContent?.includes("Protected storage unavailable"))).toBe(true);
  expect(screen.queryByLabelText("Pairing code")).not.toBeInTheDocument();
});

it("disconnects a managed account only after confirmation", async () => {
  const managed = { ...settings.accounts[0], managed: true };
  vi.mocked(agentProviderApi.get).mockResolvedValue({ ...settings, accounts: [managed] });
  const disconnect = vi.spyOn(providerConnectionApi, "disconnect").mockResolvedValue();
  render(<AgentProvidersPanel />);
  fireEvent.click(await screen.findByRole("button", { name: "Disconnect account" }));
  expect(disconnect).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: /^Disconnect$/ }));
  await waitFor(() => expect(disconnect).toHaveBeenCalledWith("workspace", managed.account_id));
});


it("names a managed ChatGPT connection correctly when Codex shares the same account", async () => {
  const chatgpt = { ...settings.accounts[0], managed: true };
  const codex = { ...chatgpt, provider_id: "codex_chatgpt_plan" as const, label: "Codex" };
  vi.mocked(agentProviderApi.get).mockResolvedValue({ ...settings, accounts: [chatgpt, codex], agents: [{ ...settings.agents[0], selection: null }] });
  render(<AgentProvidersPanel />);
  expect(await screen.findByText("ChatGPT", { exact: true })).toBeInTheDocument();
  expect(screen.queryByText("Codex", { exact: true })).not.toBeInTheDocument();
  expect(screen.getAllByRole("button", { name: "Disconnect account" })).toHaveLength(1);
  expect(screen.getByRole("combobox", { name: "Manager account for future runs" })).toHaveTextContent("Choose account");
  expect(screen.queryByText("No verified account")).not.toBeInTheDocument();
});

import { useEffect, useRef, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { agentProviderApi, type ProviderSettings } from "../api/agentProviderClient";
import { StudioSelect } from "./StudioSelect";

const choiceKey = (account: { provider_id: string; account_id: string; model: string }) => `${account.provider_id}:${account.account_id}:${account.model}`;

const roles: Record<string, string> = { MANAGER: "Manager", PRODUCT_MANAGER: "Product", ENGINEER: "Engineer" };

export function AgentProvidersPanel() {
  const workspace = useAuth()?.workspace;
  const [settings, setSettings] = useState<ProviderSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const scope = useRef(0);
  useEffect(() => {
    const request = ++scope.current;
    setSettings(null); setError(null); setBusy(null);
    if (!workspace || workspace.role !== "owner") return;
    void agentProviderApi.get(workspace.id).then(value => {
      if (scope.current === request) setSettings(value);
    }).catch(cause => {
      if (scope.current === request) setError(cause instanceof Error ? cause.message : "Couldn’t load agent accounts.");
    });
    return () => { scope.current++; };
  }, [workspace?.id, workspace?.role, reload]);

  async function assign(role: string, choice: string, revision: number) {
    const account = settings?.accounts.find(item => choiceKey(item) === choice);
    if (!workspace || !account || busy) return;
    const request = scope.current;
    setBusy(role); setError(null);
    try {
      const next = await agentProviderApi.assign(workspace.id, role, account, revision);
      if (scope.current === request) setSettings(next);
    } catch (cause) {
      if (scope.current === request) setError(cause instanceof Error ? cause.message : "Couldn’t save this assignment.");
    } finally { if (scope.current === request) setBusy(null); }
  }

  if (workspace?.role !== "owner") return null;
  return <section className="agent-provider-settings" aria-label="Agent accounts">
    <header className="team-section-heading"><h2>Agents for new runs</h2>
      <button className="studio-button" type="button" aria-label="Refresh agent accounts" disabled={!!busy} onClick={() => setReload(value => value + 1)}><RefreshCw size={15} /></button>
    </header>
    {error && <p role="alert">{error}</p>}
    {!settings && !error && <p role="status">Loading accounts…</p>}
    {settings && <>
      <div className="team-account-assignments">{settings.agents.map(agent => <label key={agent.role}>
        <span>{roles[agent.role]}</span>
        <StudioSelect aria-label={`${roles[agent.role]} account for future runs`} value={agent.selection ? choiceKey(agent.selection) : ""}
          disabled={!!busy || settings.accounts.length === 0}
          onValueChange={value => { void assign(agent.role, value, agent.revision); }}>
          {!settings.accounts.some(account => agent.selection && choiceKey(account) === choiceKey(agent.selection)) && <option value={agent.selection ? choiceKey(agent.selection) : ""} disabled>{agent.selection ? "Assigned account unavailable" : "No verified account"}</option>}
          {settings.accounts.filter(account => agent.role === "ENGINEER" || account.provider_id !== "codex_chatgpt_plan").map(account => <option key={choiceKey(account)} value={choiceKey(account)}>{account.label} · {account.model}</option>)}
        </StudioSelect>
      </label>)}</div>
    </>}
  </section>;
}

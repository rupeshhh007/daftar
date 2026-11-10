import { useEffect, useRef, useState } from "react";
import { RefreshCw, Copy, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { agentProviderApi, providerConnectionApi, type ProviderSettings } from "../api/agentProviderClient";
import type { components } from "@daftar/contracts";
import { StudioDialog } from "./StudioDialog";
import { StudioSelect } from "./StudioSelect";

const choiceKey = (account: { provider_id: string; account_id: string; model: string }) => `${account.provider_id}:${account.account_id}:${account.model}`;

const roles: Record<string, string> = { MANAGER: "Manager", PRODUCT_MANAGER: "Product", ENGINEER: "Engineer", REVIEWER: "Reviewer" };

export function AgentProvidersPanel() {
  const workspace = useAuth()?.workspace;
  const [settings, setSettings] = useState<ProviderSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const scope = useRef(0);
  const [pair, setPair] = useState<components["schemas"]["PairingResponse"] | null>(null);
  const [dialog, setDialog] = useState(false);
  const [disconnecting, setDisconnecting] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const request = ++scope.current;
    setSettings(null); setError(null); setBusy(null); setPair(null); setDialog(false); setDisconnecting(null); setCopied(false);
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

  async function connect() {
    if (!workspace || busy) return;
    const request = scope.current;
    setBusy("connect"); setError(null);
    try {
      const next = await providerConnectionApi.pair(workspace.id);
      if (request === scope.current) { setPair(next); setCopied(false); }
    } catch (cause) { if (request === scope.current) setError(cause instanceof Error ? cause.message : "Couldn’t prepare the connection."); }
    finally { if (request === scope.current) setBusy(null); }
  }
  async function disconnect() {
    if (!workspace || !disconnecting || busy) return;
    const request = scope.current;
    setBusy("disconnect"); setError(null);
    try {
      await providerConnectionApi.disconnect(workspace.id, disconnecting);
      if (request === scope.current) { setDisconnecting(null); setReload(value => value + 1); }
    } catch (cause) { if (request === scope.current) setError(cause instanceof Error ? cause.message : "Couldn’t disconnect the account."); }
    finally { if (request === scope.current) setBusy(null); }
  }
  if (workspace?.role !== "owner") return null;
  return <section className="agent-provider-settings" aria-label="Agent accounts">
    <header className="team-section-heading"><h2>Agents for new runs</h2>
      <button className="studio-button" type="button" aria-label="Refresh agent accounts" disabled={!!busy} onClick={() => setReload(value => value + 1)}><RefreshCw size={15} /></button>
    </header>
    {error && !dialog && !disconnecting && <p role="alert">{error}</p>}
    {!settings && !error && <p role="status">Loading accounts…</p>}
    {settings && <>
      {settings.hosted_connection_available && <button type="button" className="studio-button" disabled={!!busy} onClick={() => { setError(null); setDialog(true); }}>Connect ChatGPT</button>}
      {settings.accounts.filter(account => account.managed && account.provider_id === "chatgpt_plan").map(account => <div className="provider-account-row" key={account.account_id}>
        <span>{account.label}</span><button type="button" className="studio-button" disabled={!!busy} onClick={() => { setError(null); setDisconnecting(account.account_id); }}>Disconnect account</button>
      </div>)}
      <div className="team-account-assignments">{settings.agents.map(agent => <label key={agent.role}>
        <span>{roles[agent.role]}</span>
        <StudioSelect aria-label={`${roles[agent.role]} account for future runs`} value={agent.selection ? choiceKey(agent.selection) : ""}
          disabled={!!busy || settings.accounts.length === 0}
          onValueChange={value => { void assign(agent.role, value, agent.revision); }}>
          {!settings.accounts.some(account => agent.selection && choiceKey(account) === choiceKey(agent.selection)) && <option value={agent.selection ? choiceKey(agent.selection) : ""} disabled>{agent.selection ? "Assigned account unavailable" : settings.accounts.length ? "Choose account" : "No verified account"}</option>}
          {settings.accounts.filter(account => agent.role === "ENGINEER" || account.provider_id !== "codex_chatgpt_plan").map(account => <option key={choiceKey(account)} value={choiceKey(account)}>{account.label} · {account.model}</option>)}
        </StudioSelect>
      </label>)}</div>
    </>}
    {dialog && <StudioDialog label="Connect ChatGPT" busy={!!busy} onClose={() => { setDialog(false); setPair(null); setError(null); }}><div>
      <div className="team-section-heading"><h3>Connect ChatGPT</h3><button type="button" className="office-icon-button" aria-label="Close connection setup" disabled={!!busy} onClick={() => { setDialog(false); setPair(null); setError(null); }}><X size={18} /></button></div>
      <p>Move your local ChatGPT connection to {workspace.name} at {window.location.origin}. The hosted runtime will own its refreshes and use it for workspace missions.</p>
      {error && <p role="alert">{error}</p>}
      {!pair ? <button type="button" className="studio-button studio-button-primary" disabled={!!busy} onClick={() => void connect()}>{busy ? "Preparing…" : "Prepare connection"}</button> : <div className="provider-pairing">
        <label htmlFor="provider-pairing-code">Pairing code</label><input id="provider-pairing-code" type="password" readOnly value={pair.code} autoComplete="off" />
        <button type="button" className="studio-button" onClick={() => { const request = scope.current; void navigator.clipboard.writeText(pair.code).then(() => { if (request === scope.current) setCopied(true); }).catch(() => { if (request === scope.current) setError("Copy failed. Select the code to copy it."); }); }}><Copy size={16} />{copied ? "Copied" : "Copy code"}</button>
        <p>Expires {new Date(pair.expires_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</p>
        <pre><code>{`.venv/bin/python scripts/connect-hosted-account.py --url ${window.location.origin} --workspace-id ${workspace.id}`}</code></pre>
        <p>Run this in your local Daftar folder. Enter the pairing code at its hidden prompt and review the destination before confirming.</p>
        <button type="button" className="studio-button studio-button-primary" onClick={() => setReload(value => value + 1)}>Check connection</button>
      </div>}
    </div></StudioDialog>}
    {disconnecting && <StudioDialog label="Disconnect provider account" busy={!!busy} onClose={() => setDisconnecting(null)}><div><h3>Disconnect this account?</h3><p>New provider requests using this connection will stop. Existing task and check records will remain available.</p>
      {error && <p role="alert">{error}</p>}
      <div className="team-confirm-actions"><button type="button" className="studio-button" disabled={!!busy} onClick={() => setDisconnecting(null)}>Cancel</button><button type="button" className="studio-button studio-button-primary" disabled={!!busy} onClick={() => void disconnect()}>{busy ? "Disconnecting…" : "Disconnect"}</button></div>
    </div></StudioDialog>}
  </section>;
}

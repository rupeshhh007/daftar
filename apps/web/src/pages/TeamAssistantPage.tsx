import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Check, Copy, PanelLeft, Plus, X } from "lucide-react";
import { assistantApi, type AssistantChat, type AssistantChatSummary, type AssistantStatus } from "../api/assistantClient";
import { api } from "../api/client";
import { useAuth } from "../context/AuthContext";
import { useProjects } from "../context/ProjectContext";
import { AiChatInput } from "../components/AiChatInput";
import { MarkdownContent } from "../components/MarkdownContent";
import { StudioSelect } from "../components/StudioSelect";
import { StudioDialog } from "../components/StudioDialog";
import { StudioAccent } from "../components/StudioAccent";

const active = (state: string) => state === "QUEUED" || state === "RUNNING";
const failureMessages: Record<string, string> = { REAUTHENTICATION_REQUIRED: "Reconnect ChatGPT in Team → Connections", PROVIDER_DISCONNECTED: "Reconnect ChatGPT in Team → Connections", CHATGPT_RATE_LIMITED: "ChatGPT usage is temporarily limited", CHATGPT_USAGE_UNAVAILABLE: "ChatGPT allowance is unavailable; check the connected account", CHATGPT_CONNECTION_LOST: "The connection to ChatGPT was interrupted", ASSISTANT_WORKER_INTERRUPTED: "The assistant restarted before finishing", CHATGPT_MODEL_UNAVAILABLE: "The selected ChatGPT model is unavailable" };
const failureMessage = (code: string | null) => failureMessages[code || ""] || "Response did not finish";
export function TeamAssistantPage() {
  const auth = useAuth();
  const { projects } = useProjects();
  const workspace = auth?.workspace?.id;
  const { conversationId } = useParams();
  const navigate = useNavigate();
  const [chat, setChat] = useState<AssistantChat | null>(null);
  const [history, setHistory] = useState<AssistantChatSummary[]>([]);
  const [status, setStatus] = useState<AssistantStatus | null>(null);
  const [project, setProject] = useState("");
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [reload, setReload] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(() => window.matchMedia("(min-width: 1100px)").matches);
  const [compact, setCompact] = useState(() => !window.matchMedia("(min-width: 1100px)").matches);
  const [copied, setCopied] = useState<string | null>(null);
  const [targets, setTargets] = useState<Record<string, string>>({});
  const epoch = useRef(0);
  const pending = useRef<{ fingerprint: string; createKey: string; sendKey: string; conversation?: string } | null>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const current = chat?.id === conversationId ? chat : null;
  const waiting = current?.messages.find(message => active(message.state));
  useEffect(() => { setText(""); setBusy(false); pending.current = null; setTargets({}); }, [workspace, conversationId]);
  useEffect(() => {
    const media = window.matchMedia("(min-width: 1100px)");
    const resize = () => { setCompact(!media.matches); setHistoryOpen(media.matches); };
    media.addEventListener("change", resize);
    return () => media.removeEventListener("change", resize);
  }, []);

  useEffect(() => {
    if (!workspace) return;
    const request = ++epoch.current;
    let mounted = true;
    let timer: ReturnType<typeof setTimeout>;
    setChat(value => value?.id === conversationId ? value : null);
    setError(null); setActionError(null);
    async function load() {
      if (document.visibilityState === "hidden") return;
      try {
        const [availability, conversations, detail] = await Promise.all([
          assistantApi.status(workspace!), assistantApi.list(workspace!),
          conversationId ? assistantApi.get(workspace!, conversationId) : Promise.resolve(null),
        ]);
        if (!mounted || request !== epoch.current) return;
        setStatus(availability); setHistory(conversations.items); setChat(detail); setError(null);
        if (detail?.messages.some(message => active(message.state))) timer = setTimeout(() => void load(), 2000);
      } catch (cause) {
        if (mounted && request === epoch.current) {
          setError(cause instanceof Error ? cause.message : "Couldn’t load chat");
          setChat(null);
        }
      }
    }
    const refresh = () => { clearTimeout(timer); void load(); };
    void load();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", refresh);
    return () => { mounted = false; epoch.current++; clearTimeout(timer); window.removeEventListener("focus", refresh); document.removeEventListener("visibilitychange", refresh); };
  }, [workspace, conversationId, reload]);
  useEffect(() => { if (nearBottom.current && scroll.current) scroll.current.scrollTop = scroll.current.scrollHeight; }, [current?.messages]);

  async function send() {
    if (!workspace || !text.trim() || text.length > 8000 || busy || waiting || (conversationId && !current)) return;
    const request = epoch.current;
    const content = text.trim();
    const fingerprint = JSON.stringify([workspace, conversationId || null, project, content]);
    if (pending.current?.fingerprint !== fingerprint) pending.current = { fingerprint, createKey: crypto.randomUUID(), sendKey: crypto.randomUUID(), conversation: conversationId };
    const operation = pending.current;
    setBusy(true); setActionError(null);
    try {
      if (!operation.conversation) operation.conversation = (await assistantApi.create(workspace, project || null, operation.createKey)).id;
      if (request !== epoch.current) return;
      const detail = await assistantApi.send(workspace, operation.conversation, content, operation.sendKey);
      if (request !== epoch.current) return;
      pending.current = null; setText(""); setChat(detail); nearBottom.current = true;
      navigate(`/app/chat/${detail.id}`); setReload(value => value + 1);
    } catch (cause) { if (request === epoch.current) setActionError(cause instanceof Error ? cause.message : "Couldn’t send message"); }
    finally { if (request === epoch.current) setBusy(false); }
  }
  async function stop() {
    if (!workspace || !current || !waiting || busy) return;
    const request = epoch.current;
    setBusy(true); setActionError(null);
    try {
      const value = await assistantApi.cancel(workspace, current.id, waiting.id);
      if (request === epoch.current) { setChat(value); setReload(n => n + 1); }
    } catch (cause) { if (request === epoch.current) setActionError(cause instanceof Error ? cause.message : "Couldn’t stop response"); }
    finally { if (request === epoch.current) setBusy(false); }
  }
  async function createMission(message: AssistantChat["messages"][number]) {
    const target = current?.project_id || targets[message.id];
    if (!target || !message.mission_draft || busy) return;
    const request = epoch.current;
    setBusy(true); setActionError(null);
    try {
      const title = message.mission_draft.split("\n").find(line => line.trim())?.replace(/^#+\s*/, "").slice(0, 120) || "Mission";
      const value = await api.createRun(target, { request_text: message.mission_draft, title }, `assistant-${message.id}`);
      if (request === epoch.current) navigate(`/app/projects/${target}/missions/${value.run.id}`);
    } catch (cause) { if (request === epoch.current) setActionError(cause instanceof Error ? cause.message : "Couldn’t create mission"); }
    finally { if (request === epoch.current) setBusy(false); }
  }
  function newChat() { epoch.current++; pending.current = null; setText(""); setBusy(false); setChat(null); setActionError(null); navigate("/app/chat"); setReload(value => value + 1); }
  const historyPanel = <aside className="assistant-history" aria-label="Chat history"><div className="assistant-history-actions"><button className="studio-button" onClick={() => { newChat(); if (compact) setHistoryOpen(false); }}><Plus size={16} /> New chat</button>{compact && <button className="icon-button" aria-label="Close chat history" onClick={() => setHistoryOpen(false)}><X size={18} /></button>}</div><nav>{history.map(item => <Link key={item.id} to={`/app/chat/${item.id}`} aria-current={item.id === conversationId ? "page" : undefined} onClick={() => { if (item.id !== conversationId) { setText(""); setBusy(false); pending.current = null; } if (compact) setHistoryOpen(false); }}>{item.title}</Link>)}</nav></aside>;
  return <section className="assistant-chat" aria-label="ChatGPT assistant">
    {historyOpen && (compact ? <StudioDialog label="Chat history" onClose={() => setHistoryOpen(false)}><div className="assistant-history-drawer">{historyPanel}</div></StudioDialog> : historyPanel)}
    <div className="assistant-main">
      <header className="assistant-header"><button className="icon-button" aria-label="Toggle chat history" aria-expanded={historyOpen} onClick={() => setHistoryOpen(value => !value)}><PanelLeft size={20} /></button><h1>ChatGPT</h1>{!conversationId && <StudioSelect aria-label="Project context" value={project} onValueChange={setProject}><option value="">No project</option>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</StudioSelect>}{current?.project_id && <Link className="studio-button" to={`/app/projects/${current.project_id}`}>{projects.find(item => item.id === current.project_id)?.name || "Project"}</Link>}<button className="icon-button" aria-label="New chat" onClick={newChat}><Plus size={20} /></button></header>
      {(error || actionError) && <div role="alert" className="assistant-error">{actionError || error}<button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh</button></div>}
      {status && !status.configured && <div role="status" className="assistant-error">Assistant needs setup<Link to="/app/team#connections" className="studio-button">Connections</Link></div>}
      {status?.configured && !status.worker_online && <div role="status" className="assistant-error">Assistant offline<button className="studio-button" onClick={() => setReload(value => value + 1)}>Refresh</button></div>}
      <div className="assistant-transcript" ref={scroll} onScroll={() => { const el = scroll.current; if (el) nearBottom.current = el.scrollHeight-el.scrollTop-el.clientHeight < 100; }}>
        {!conversationId && <div className="assistant-empty" aria-hidden="true"><StudioAccent /></div>}
        {conversationId && !current && !error && <p role="status">Loading chat…</p>}
        {current?.messages.map(message => <article key={message.id} className={`assistant-message assistant-${message.role}`} aria-label={message.role === "user" ? "Your message" : "ChatGPT response"}>
          {message.body && (message.role === "assistant" ? <MarkdownContent content={message.body} /> : <p>{message.body}</p>)}
          {active(message.state) && <p role="status">{message.state === "QUEUED" ? "Queued…" : "Responding…"}</p>}
          {["FAILED", "INTERRUPTED", "CANCELLED"].includes(message.state) && <p role="status">{message.state === "CANCELLED" ? "Stopped" : failureMessage(message.error_code)}<button className="studio-button" onClick={() => setText(current.messages.find(item => item.seq === message.seq-1)?.body || "")}>Use previous message</button></p>}
          {message.mission_draft && <details className="assistant-draft"><summary>Mission draft</summary><MarkdownContent content={message.mission_draft} /></details>}
          {message.role === "assistant" && message.state === "COMPLETED" && <div className="assistant-message-actions"><button className="icon-button" aria-label="Copy response" onClick={() => void navigator.clipboard.writeText(message.body).then(() => setCopied(message.id)).catch(() => setActionError("Couldn’t copy response"))}>{copied === message.id ? <Check size={16} /> : <Copy size={16} />}</button>{message.mission_draft && <>{!current.project_id && <StudioSelect aria-label="Mission project" value={targets[message.id] || ""} onValueChange={id => setTargets(value => ({ ...value, [message.id]: id }))}><option value="">Choose project</option>{projects.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</StudioSelect>}<button className="studio-button" disabled={busy || (!current.project_id && !targets[message.id])} onClick={() => void createMission(message)}>Create mission</button></>}</div>}
        </article>)}
      </div>
      <div className="assistant-composer"><AiChatInput value={text} onChange={setText} maxLength={8000} onSubmit={() => void send()} onCancel={() => void stop()} isStreaming={Boolean(waiting)} disabled={busy || !status?.configured || !status.worker_online || Boolean(conversationId && !current)} /></div>
    </div>
  </section>;
}

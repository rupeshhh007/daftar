import { useEffect, useRef, useState, type FormEvent } from "react";
import { ArrowDown, Send } from "lucide-react";
import { teamChatApi, type TeamMessage } from "../api/teamChatClient";
import { TeamRequestError } from "../api/teamClient";

function mergeMessages(current: TeamMessage[], incoming: TeamMessage[]) {
  return [...new Map([...current, ...incoming].map(item => [item.id, item])).values()].sort((a, b) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) ||
    (a.created_at.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0").localeCompare((b.created_at.match(/\.(\d+)/)?.[1] ?? "").padEnd(6, "0")) || a.id.localeCompare(b.id));
}
const accessLost = (cause: unknown) => cause instanceof TeamRequestError && ["WORKSPACE_NOT_FOUND", "SIGN_IN_REQUIRED"].includes(cause.code);

export function TeamChat({ workspaceId, userId }: { workspaceId: string; userId: string }) {
  const [messages, setMessages] = useState<TeamMessage[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [body, setBody] = useState("");
  const [ready, setReady] = useState(false);
  const [sending, setSending] = useState(false);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unread, setUnread] = useState(false);
  const [allowed, setAllowed] = useState(true);
  const version = useRef(0);
  const latest = useRef<string | undefined>(undefined);
  const history = useRef<HTMLDivElement>(null);
  const nearBottom = useRef(true);
  const pending = useRef<{ key: string; body: string } | null>(null);
  const scrollBottom = () => { if (history.current) history.current.scrollTop = history.current.scrollHeight; nearBottom.current = true; setUnread(false); };

  useEffect(() => {
    const scope = ++version.current;
    let timer: ReturnType<typeof setTimeout>;
    let polling = false;
    let denied = false;
    latest.current = undefined; nearBottom.current = true; pending.current = null;
    setMessages([]); setCursor(null); setBody(""); setReady(false); setError(null); setAllowed(true); setSending(false); setLoadingOlder(false); setUnread(false);
    async function poll() {
      if (polling || denied || document.hidden) return;
      polling = true;
      let more = false;
      try {
        const initial = !latest.current;
        const page = await teamChatApi.messages(workspaceId, latest.current ? { after: latest.current } : undefined);
        if (version.current !== scope) return;
        setMessages(current => mergeMessages(current, page.items));
        if (initial) setCursor(page.older_than);
        if (page.items.length) {
          latest.current = page.items[page.items.length - 1].id;
          if (nearBottom.current) requestAnimationFrame(() => { if (version.current === scope) scrollBottom(); });
          else setUnread(true);
        }
        more = page.more_after;
        setReady(true); setError(null);
      } catch (cause) {
        if (version.current !== scope) return;
        setError(cause instanceof Error ? cause.message : "Couldn’t load team chat.");
        if (accessLost(cause)) { denied = true; setAllowed(false); setMessages([]); setBody(""); setCursor(null); }
      } finally {
        polling = false;
        if (version.current === scope && !denied) timer = setTimeout(() => void poll(), more ? 100 : 3000);
      }
    }
    const focus = () => { clearTimeout(timer); void poll(); };
    void poll();
    window.addEventListener("focus", focus); document.addEventListener("visibilitychange", focus);
    return () => { version.current++; clearTimeout(timer); window.removeEventListener("focus", focus); document.removeEventListener("visibilitychange", focus); };
  }, [workspaceId, userId]);

  async function send(event: FormEvent) {
    event.preventDefault();
    if (!body.trim() || sending || !allowed) return;
    const scope = version.current;
    const text = body.trim();
    if (!pending.current || pending.current.body !== text) pending.current = { key: crypto.randomUUID(), body: text };
    setSending(true); setError(null);
    try {
      const saved = await teamChatApi.send(workspaceId, text, pending.current.key);
      if (version.current !== scope) return;
      setMessages(current => mergeMessages(current, [saved])); setBody(""); pending.current = null;
      requestAnimationFrame(() => { if (version.current === scope) scrollBottom(); });
    } catch (cause) {
      if (version.current === scope) {
        setError(cause instanceof Error ? cause.message : "Message wasn’t confirmed. Retry to check delivery.");
        if (accessLost(cause)) { setAllowed(false); setMessages([]); setBody(""); }
      }
    } finally { if (version.current === scope) setSending(false); }
  }
  async function older() {
    if (!cursor || loadingOlder) return;
    const scope = version.current;
    const node = history.current;
    const previousHeight = node?.scrollHeight ?? 0;
    const previousTop = node?.scrollTop ?? 0;
    setLoadingOlder(true);
    try {
      const page = await teamChatApi.messages(workspaceId, { older_than: cursor });
      if (version.current !== scope) return;
      setMessages(current => mergeMessages(current, page.items)); setCursor(page.older_than);
      requestAnimationFrame(() => { if (version.current === scope && node) node.scrollTop = previousTop + node.scrollHeight - previousHeight; });
    } catch (cause) { if (version.current === scope) setError(cause instanceof Error ? cause.message : "Couldn’t load earlier messages."); }
    finally { if (version.current === scope) setLoadingOlder(false); }
  }
  return <section className="team-chat" aria-label="Team chat">
    <div className="team-chat-history" ref={history} tabIndex={0} aria-label="Messages" onScroll={() => { const node = history.current; nearBottom.current = !!node && node.scrollHeight - node.scrollTop - node.clientHeight < 70; if (nearBottom.current) setUnread(false); }}>
      {cursor && <button className="subsection-link" disabled={loadingOlder} onClick={() => void older()}>{loadingOlder ? "Loading…" : "Earlier messages"}</button>}
      {!ready && !error && <p role="status">Loading chat…</p>}
      {ready && !messages.length && allowed && <p className="team-chat-empty">Start the conversation.</p>}
      <ol aria-label="Team messages">{messages.map(message => <li key={message.id} className={message.author_id === userId ? "team-chat-message mine" : "team-chat-message"}>
        <header><span>{message.author_id === userId ? "You" : message.author_email}</span><time dateTime={message.created_at} title={new Date(message.created_at).toLocaleString()}>{new Date(message.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</time></header>
        <p>{message.body}</p>
      </li>)}</ol>
    </div>
    {unread && <button className="team-chat-new studio-button" onClick={scrollBottom}><ArrowDown size={14} />New messages</button>}
    {error && <p role="alert">{error}</p>}
    <form onSubmit={event => void send(event)} className="team-chat-compose">
      <label className="sr-only" htmlFor="team-chat-message">Message your team</label>
      <textarea id="team-chat-message" rows={2} maxLength={4000} value={body} disabled={sending || !allowed} placeholder="Message your team…" onChange={event => setBody(event.target.value)} />
      <button type="submit" className="studio-button studio-button-primary" disabled={sending || !allowed || !body.trim()}><Send size={17} />{sending ? "Sending…" : "Send"}</button>
    </form>
  </section>;
}

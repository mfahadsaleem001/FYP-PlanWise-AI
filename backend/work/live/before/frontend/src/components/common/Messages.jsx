import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, Check, CheckCheck, Headphones, MessageSquare, Search, Send } from "lucide-react";
import { inboxRequest, useMessageReceipts } from "./useMessageReceipts";
import { Page } from "../../pages/app/WorkspaceUI";
import "./Messages.css";

const PAGE_SIZE = 50;
const timeFormat = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const dayFormat = new Intl.DateTimeFormat(undefined, { day: "numeric", month: "short", year: "numeric" });

function utc(value) {
  return new Date(value.endsWith("Z") ? value : value + "Z");
}

function mergeHistory(previous, incoming) {
  const byId = new Map(previous.map(message => [message.id, message]));
  for (const message of incoming) {
    const saved = byId.get(message.id);
    byId.set(message.id, saved?.seen_at ? saved : message);
  }
  return [...byId.values()].sort((a, b) => a.id - b.id);
}

// Keep one request in flight per feed and suspend polling in hidden tabs.
function useFeed(admin, endpoint, accept) {
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const refresh = useCallback(() => setVersion(v => v + 1), []);
  useEffect(() => {
    let timer;
    const controller = new AbortController();
    async function poll() {
      if (document.hidden) return;
      try {
        const data = await inboxRequest(admin, endpoint, "GET", undefined, controller.signal);
        if (!controller.signal.aborted) {
          accept(data);
          setError("");
        }
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(poll, 4000);
      }
    }
    poll();
    document.addEventListener("visibilitychange", refresh);
    return () => {
      controller.abort();
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [accept, admin, endpoint, refresh, version]);
  return { error, refresh };
}

function Conversation({ thread, admin, back, refreshList }) {
  const path = thread.key + "/history";
  const [rows, setRows] = useState(null);
  const [older, setOlder] = useState(false);
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState("");
  const log = useRef(null);
  const input = useRef(null);
  const follow = useRef(true);
  const prepend = useRef(null);
  const initial = useRef(true);
  const lock = useRef(false);

  const accept = useCallback(batch => {
    if (initial.current) {
      setOlder(batch.length === PAGE_SIZE);
      initial.current = false;
    }
    setRows(prev => mergeHistory(prev || [], batch));
  }, []);
  const feed = useFeed(admin, path, accept);
  useMessageReceipts(log, thread.key, admin, rows, refreshList);

  useLayoutEffect(() => {
    const node = log.current;
    if (prepend.current !== null) {
      node.scrollTop += node.scrollHeight - prepend.current;
      prepend.current = null;
    } else if (follow.current) node.scrollTop = node.scrollHeight;
  }, [rows]);

  async function loadEarlier() {
    setLoading(true);
    setError("");
    try {
      const batch = await inboxRequest(admin, path + "?before=" + rows[0].id);
      if (!log.current) return;
      prepend.current = log.current.scrollHeight;
      setOlder(batch.length === PAGE_SIZE);
      setRows(prev => mergeHistory(prev, batch));
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  async function send(event) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || lock.current) return;
    lock.current = true;
    setSending(true);
    setError("");
    try {
      const sent = await inboxRequest(admin, path, "POST", { message });
      follow.current = true;
      setRows(prev => mergeHistory(prev || [], [sent]));
      setDraft("");
      refreshList();
      requestAnimationFrame(() => input.current?.focus());
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
      lock.current = false;
    }
  }

  return <section className="inbox-thread" aria-label="Conversation">
    <header>
      <button className="inbox-back" onClick={back} aria-label="All conversations"><ArrowLeft size={20}/></button>
      <span className="inbox-icon"><MessageSquare size={20}/></span>
      <div><h2>{thread.title}</h2><small>{admin ? thread.owner : "PlanWise Admin"}{thread.status && " · " + thread.status}</small></div>
    </header>
    <div className="inbox-log" role="log" aria-label="Messages" ref={log} onScroll={e => {
      const el = e.currentTarget;
      follow.current = el.scrollHeight - el.scrollTop - el.clientHeight < 70;
    }}>
      {older && <button className="inbox-earlier" disabled={loading} onClick={loadEarlier}>{loading ? "Loading…" : "Earlier messages"}</button>}
      {!rows && !feed.error && <p>Loading conversation…</p>}
      {rows?.length === 0 && <div className="inbox-empty"><Headphones size={32}/><h3>Start the conversation</h3>
        <p>{admin ? "Send a message about this request." : "Ask the admin about your project, estimate or account."}</p></div>}
      {rows?.map((row, index) => {
        const mine = row.sender_role === (admin ? "admin" : "user");
        const created = utc(row.created_at);
        const day = dayFormat.format(created);
        const newDay = !index || day !== dayFormat.format(utc(rows[index - 1].created_at));
        return <div key={row.id}>
          {newDay && <div className="inbox-date">{day}</div>}
          <article className={mine ? "inbox-bubble inbox-mine" : "inbox-bubble"}
            data-unread-id={!mine && !row.seen_at ? row.id : undefined}>
            <strong>{mine ? (admin ? row.sender_name + " · Admin" : "You") : (admin ? row.sender_name : "PlanWise Admin")}</strong>
            <p dir="auto">{row.message}</p>
            <footer><time dateTime={created.toISOString()}>{timeFormat.format(created)}</time>
              {mine && (row.seen_at ? <span title={utc(row.seen_at).toLocaleString()}><CheckCheck size={16}/> Seen</span> : <span><Check size={15}/> Sent</span>)}
            </footer>
          </article>
        </div>;
      })}
    </div>
    {(feed.error || error) && <div role="alert">{error || feed.error}</div>}
    {thread.status === "withdrawn" ? <p className="inbox-readonly">This request was withdrawn. Its messages are read-only.</p> :
      <form onSubmit={send}>
        <textarea aria-label="Message" placeholder="Write a message…" rows={2} ref={input}
          maxLength={5000} value={draft} readOnly={sending} onChange={e => setDraft(e.target.value)}
          onKeyDown={e => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && matchMedia("(pointer:fine)").matches) {
              e.preventDefault();
              e.currentTarget.form.requestSubmit();
            }
          }}/>
        <button type="submit" disabled={!draft.trim() || sending} aria-label="Send message"><Send size={18}/>{sending ? "Sending…" : "Send"}</button>
      </form>}
  </section>;
}

function selection() {
  const params = new URLSearchParams(location.search);
  if (params.has("request")) return "project-" + params.get("request");
  if (params.has("support")) return "support-" + params.get("support");
  return null;
}

export default function Messages({ admin = false }) {
  const [threads, setThreads] = useState(null);
  const [key, setKey] = useState(selection);
  const [term, setTerm] = useState("");
  const acceptThreads = useCallback(list => {
    setThreads(list);
    if (admin && list.length && window.matchMedia("(min-width: 761px)").matches) {
      setKey(current => current || list[0].key);
    }
  }, [admin]);
  const { error, refresh } = useFeed(admin, "threads", acceptThreads);
  const selected = key ? threads?.find(t => t.key === key) :
    (admin ? threads?.[0] : threads?.find(t => t.key.startsWith("support-")));
  const results = threads?.filter(t => [t.title,t.owner,t.preview].join(" ").toLowerCase().includes(term.trim().toLowerCase()));
  const unread = threads?.reduce((n,t) => n + t.unread, 0) || 0;

  useEffect(() => {
    function sync() { setKey(selection()); }
    window.addEventListener("popstate", sync);
    return () => window.removeEventListener("popstate", sync);
  }, []);

  function choose(next) {
    const [type,id] = next?.split("-") || [];
    const query = next ? "?" + (type === "project" ? "request" : "support") + "=" + id : "";
    history.replaceState(null, "", location.pathname + query);
    setKey(next);
  }

  const summary = unread ? unread + " unread" : "Conversations";
  const inbox = <div className="pw-inbox">
    {admin && (
      <div className="inbox-heading">
        <div><small>Customer support</small><h1>Messages</h1></div>
        <span>{summary}</span>
      </div>
    )}
    {error && <div role="alert">{error} <button onClick={refresh}>Retry</button></div>}
    <div className="inbox-shell" data-open={Boolean(key && selected)}>
      <aside aria-label="Conversations">
        <label><Search size={18}/><input type="search" aria-label="Search conversations" placeholder="Search conversations" value={term} onChange={e => setTerm(e.target.value)}/></label>
        <div className="inbox-list">
          {results?.map(t => <button key={t.key} onClick={() => choose(t.key)} aria-current={selected?.key===t.key}>
            <strong>{admin ? t.owner + " · " + t.title : t.title}</strong>
            {!!t.unread && <b>{t.unread}</b>}
            <span>{t.preview || (t.status==="withdrawn" ? "Read-only" : "Start a conversation")}</span>
          </button>)}
          {!threads && !error && <p>Loading conversations…</p>}
          {results?.length===0 && <p>{term ? "No matching conversations." : "No conversations yet."}</p>}
          {threads && key && !selected && <p>Conversation unavailable. Choose another thread.</p>}
        </div>
      </aside>
      {selected ? <Conversation key={selected.key} thread={selected} admin={admin} back={()=>choose(null)} refreshList={refresh}/> :
        <div className="inbox-empty"><MessageSquare size={30}/>Choose a conversation</div>}
    </div>
  </div>;

  if (admin) return inbox;

  return (
    <>
      <Page
        label="Admin support"
        title="Messages"
        description="Ask the admin a question or follow up on a project request."
        action={<span className="inbox-summary"><MessageSquare size={17} />{summary}</span>}
      />
      {inbox}
    </>
  );
}

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { MessageSquare, Send, ShieldCheck, Users } from "lucide-react";
import { CollaborationHeader, ProjectSearch } from "./Collaboration";
import { employeeApi, useEmployee } from "./employeeApi";
import { adminInbox } from "../../services/api";
import "./EmployeeMessages.css";

const channels = [
  ["admin", "Project admin", ShieldCheck],
  ["team", "Project team", Users],
];

function Conversation({ path, request, label, draft, edit }) {
  const log = useRef(null);
  const composer = useRef(null);
  const [rows, setRows] = useState([]);
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [older, setOlder] = useState(false);
  const offset = useRef(null);

  function merge(items) {
    setRows(previous => {
      const unique = new Map(previous.map(item => [item.id, item]));
      items.forEach(item => unique.set(item.id, item));
      return [...unique.values()].sort((a, b) => a.id - b.id);
    });
  }

  useEffect(() => {
    const controller = new AbortController();
    let initial = true;
    async function load() {
      if (document.hidden) return;
      try {
        const items = await request(path, "GET", undefined, controller.signal);
        if (controller.signal.aborted) return;
        if (initial) setOlder(items.length === 50);
        initial = false;
        merge(items);
        setError("");
      } catch (err) {
        if (!controller.signal.aborted) setError(err.message);
      }
    }
    load();
    const timer = setInterval(load, 5000);
    return () => { clearInterval(timer); controller.abort(); };
  }, [path, request]);

  async function previous() {
    try {
      const items = await request(path + "?before=" + rows[0].id, "GET");
      offset.current = log.current.scrollHeight - log.current.scrollTop;
      setOlder(items.length === 50);
      merge(items);
    } catch (err) { setError(err.message); }
  }

  useLayoutEffect(() => {
    const field = composer.current;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + 2 + "px";
  }, [draft]);

  useLayoutEffect(() => {
    const node = log.current;
    node.scrollTop = node.scrollHeight - (offset.current ?? 0);
    offset.current = null;
  }, [rows.length]);

  async function send(event) {
    event.preventDefault();
    if (!draft.trim() || sending) return;
    setSending(true);
    try {
      merge([await request(path, "POST", { body: draft.trim() })]);
      edit("");
    } catch (err) { setError(err.message); }
    finally { setSending(false); }
  }

  return <>
    <div className="em-log" ref={log} role="log" aria-label={label}>
      {older && <button onClick={previous}>Earlier messages</button>}
      {!rows.length && <p>No messages yet.</p>}
      {rows.map(row => (
        <article key={row.id} className={row.mine ? "em-own" : ""}>
          <strong>{row.mine ? "You" : row.name}</strong>
          {row.text && <p dir="auto">{row.text}</p>}
          <small>{new Date(row.time).toLocaleString()}</small>
        </article>
      ))}
    </div>
    {error && <p role="alert">{error}</p>}
    <form onSubmit={send}>
      <textarea ref={composer} rows={1} maxLength={5000} readOnly={sending}
        aria-label={label} placeholder={"Message " + label + "…"} value={draft}
        onChange={event => edit(event.target.value)}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form.requestSubmit();
          }
        }} />
      <button className="ecoll-action" type="submit" aria-label="Send message" disabled={sending || !draft.trim()}><Send size={18} /></button>
    </form>
  </>;
}

export default function EmployeeMessages({ admin = false }) {
  const employee = useEmployee();
  const params = new URLSearchParams(location.search);
  const [selected, setSelected] = useState(params.get("project"));
  const [channel, setChannel] = useState(!admin && params.get("channel") === "team" ? "team" : "admin");
  const [search, setSearch] = useState("");
  const [threads, setThreads] = useState([]);
  const [error, setError] = useState("");
  const [drafts, setDrafts] = useState({});
  useEffect(() => {
    if (!admin) return;
    const controller = new AbortController();
    adminInbox("/employee/admin/threads", "GET", undefined, controller.signal)
      .then(setThreads).catch(err => { if (!controller.signal.aborted) setError(err.message); });
    return () => controller.abort();
  }, [admin]);

  const projects = admin ? threads : employee.projects;
  const project = projects.find(item => String(item.id) === selected) || projects[0];
  if (!project) return <section className="ed-page ed-card"><h2>Messages</h2>
    <p>{error || "Conversations will appear when a project is assigned."}</p></section>;
  const path = admin ? "/employee/admin/threads/" + project.id : "/projects/" + project.id + "/messages/" + channel;
  const matches = projects.filter(item => [item.name, item.employee, item.email].join(" ").toLowerCase().includes(search.trim().toLowerCase()));
  const [, channelName, ChannelIcon] = channels.find(([id]) => id === channel);
  function select(next, type) {
    setSelected(String(next.id));
    setChannel(type);
    if (admin) return;
    const top = window.scrollY;
    history.replaceState(history.state, "", "?project=" + next.id + "&channel=" + type);
    window.scrollTo({ top, behavior: "instant" });
  }

  return (
    <div className="ed-page em-page">
      {!admin && <CollaborationHeader title="Messages" icon={MessageSquare} count={projects.length}
        unit="Projects" action={<a href={"/employee/team?project=" + project.id}>View team <Users size={16} /></a>}>
        Contact your project admin privately or share updates with the team.
      </CollaborationHeader>}
      <section className="ed-card em-shell" data-channel={channel}>
        <aside>
          <h2>Conversations</h2>
          <ProjectSearch value={search} onChange={setSearch} label="Search conversations" />
          <div className="em-options">
            {matches.map(item => (
              <button key={item.id} aria-pressed={item.id === project.id} onClick={() => select(item, channel)}>
                <strong>{item.name}</strong>
                <span>{admin ? item.employee : item.role}</span>
                <small>{admin ? item.email : item.status}</small>
              </button>
            ))}
            {!matches.length && <p>No matching projects.</p>}
          </div>
        </aside>
        <div className="em-thread">
          <div className="em-top">
            <div className="em-project">
              {admin ? <strong>{project.name}</strong> : <a href={"/employee/projects/" + project.id}>{project.name}</a>}
              <p>{admin ? project.email : [project.role, project.status].join(" · ")}</p>
            </div>
            {!admin && <div role="group" aria-label="Channel">
              {channels.map(([id, label, Icon]) => (
                <button className="ecoll-action" key={id} aria-pressed={channel === id} onClick={() => select(project, id)}>
                  <Icon size={16} />{label}
                </button>
              ))}
            </div>}
          </div>
          <div className="em-context"><ChannelIcon size={16} /> {admin ? project.employee : channelName}</div>
          <Conversation key={path} path={path} request={admin ? adminInbox : employeeApi}
            label={admin ? project.employee : channelName} draft={drafts[path] || ""}
            edit={value => setDrafts(old => ({ ...old, [path]: value }))} />
        </div>
      </section>
    </div>
  );
}

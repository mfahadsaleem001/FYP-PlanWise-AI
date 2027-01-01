import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { FolderKanban, MessageSquare, Paperclip, Send, ShieldCheck, Users, X } from "lucide-react";
import { CollaborationHeader, CollaborationStats, ProjectSearch } from "./Collaboration";
import { projects, conversations } from "./collaborationPreview";
import "./EmployeeMessages.css";

const channels = [
  ["admin", "Project admin", ShieldCheck],
  ["team", "Project team", Users],
];

function ChatLog({ rows, label }) {
  const log = useRef(null);
  useLayoutEffect(() => {
    log.current.scrollTop = log.current.scrollHeight;
  }, [rows]);
  return (
    <div className="em-log" ref={log} role="log" aria-label={label}>
      {rows.map(row => (
        <article key={row.id} className={row.sender === "employee" ? "em-own" : ""}>
          <strong>{row.sender === "employee" ? "You" : row.name}</strong>
          {row.text && <p dir="auto">{row.text}</p>}
          {row.file && <a download={row.file.name} href={row.url}>{row.file.name}</a>}
          <small>{row.time}{row.local && " · Local preview"}</small>
        </article>
      ))}
    </div>
  );
}

export default function EmployeeMessages() {
  const params = new URLSearchParams(location.search);
  const [project, setProject] = useState(() =>
    projects.find(item => item.id === Number(params.get("project"))) || projects[0]
  );
  const [channel, setChannel] = useState(params.get("channel") === "team" ? "team" : "admin");
  const [search, setSearch] = useState("");
  const [threads, setThreads] = useState(conversations);
  const [drafts, setDrafts] = useState({});
  const composer = useRef(null);
  const fileInput = useRef(null);
  const urls = useRef([]);
  const key = project.id + "-" + channel;
  const draft = drafts[key] || { text: "" };
  const [, channelName, ChannelIcon] = channels.find(([id]) => id === channel);
  const rows = threads[project.id][channel];
  const canSend = Boolean(draft.text.trim() || draft.file);
  const matches = projects.filter(item => item.name.toLowerCase().includes(search.trim().toLowerCase()));
  const all = Object.values(threads);
  const count = type => all.reduce((sum, thread) => sum + thread[type].length, 0);

  // Fit the draft within the composer without resizing the conversation panel.
  useLayoutEffect(() => {
    const field = composer.current;
    field.style.height = "auto";
    field.style.height = field.scrollHeight + 2 + "px";
  }, [key, draft.text]);

  useEffect(() => {
    const files = urls.current;
    return () => files.forEach(url => URL.revokeObjectURL(url));
  }, []);

  function select(next, type) {
    setProject(next);
    setChannel(type);
    // The app scrolls to the top on URL updates, even for in-page tabs.
    const top = window.scrollY;
    history.replaceState(history.state, "", `?project=${next.id}&channel=${type}`);
    window.scrollTo({ top, behavior: "instant" });
  }

  function edit(change) {
    setDrafts(previous => ({ ...previous, [key]: { ...draft, ...change } }));
  }

  function send(event) {
    event.preventDefault();
    if (!canSend) return;
    const url = draft.file ? URL.createObjectURL(draft.file) : null;
    if (url) urls.current.push(url);
    const message = {
      id: "local-" + rows.length,
      sender: "employee",
      text: draft.text.trim(),
      file: draft.file,
      url,
      local: true,
      time: new Date().toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    };
    setThreads({ ...threads, [project.id]: { ...threads[project.id], [channel]: [...rows, message] } });
    edit({ text: "", file: null });
  }

  return (
    <div className="ed-page em-page">
      <CollaborationHeader title="Messages" icon={MessageSquare} count={all.length * channels.length}
        unit="Conversations" action={<a href={"/employee/team?project=" + project.id}>View team <Users size={16} /></a>}>
        Preview only · Messages and files stay on this page until you leave or refresh.
      </CollaborationHeader>
      <CollaborationStats items={[
        ["Projects", projects.length, FolderKanban, "wine"],
        ["Admin messages", count("admin"), ShieldCheck, "indigo"],
        ["Team messages", count("team"), Users, "gold"],
        ["My messages", all.flatMap(thread => [...thread.team, ...thread.admin]).filter(m => m.sender === "employee").length, Send, "teal"],
      ]} />
      <section className="ed-card em-shell" data-channel={channel}>
        <aside>
          <h2>Conversations</h2>
          <ProjectSearch value={search} onChange={setSearch} label="Search projects" />
          <div className="em-options">
            {matches.map(item => {
              const latest = threads[item.id][channel].at(-1);
              return (
                <button key={item.id} aria-pressed={item.id === project.id} onClick={() => select(item, channel)}>
                  <strong>{item.name}</strong>
                  <span>{latest?.text || latest?.file?.name || "No messages yet"}</span>
                  <small>{latest?.time}</small>
                </button>
              );
            })}
            {!matches.length && <p>No matching projects.</p>}
          </div>
        </aside>
        <div className="em-thread">
          <div className="em-top">
            <div className="em-project">
              <a href={"/employee/projects/" + project.id}>{project.name}</a>
              <p>{project.role} · {project.status} · {project.progress}% complete</p>
            </div>
            <div role="group" aria-label="Channel">
              {channels.map(([id, label, Icon]) => (
                <button className="ecoll-action" key={id} aria-pressed={channel === id} onClick={() => select(project, id)}>
                  <Icon size={16} />{label}
                </button>
              ))}
            </div>
          </div>
          <div className="em-context" role="status">
            <span key={key}>
              <ChannelIcon size={15} aria-hidden="true" />
              {channel === "admin" ? "Chat with project admin" : "Team discussion"}
            </span>
          </div>
          <ChatLog key={key} rows={rows} label={channelName + " messages"} />
          {draft.file && <div className="em-file">{draft.file.name}
            <button aria-label="Remove file" onClick={() => edit({ file: null })}><X size={16} /></button>
          </div>}
          <form onSubmit={send}>
            <input hidden type="file" ref={fileInput} onChange={event => {
              if (event.target.files[0]) edit({ file: event.target.files[0] });
              event.target.value = "";
            }} />
            <button type="button" aria-label="Attach file" onClick={() => fileInput.current.click()}><Paperclip size={18} /></button>
            <textarea ref={composer} aria-label={"Message " + channelName} rows={1} value={draft.text} placeholder={"Message the " + channel + "…"}
              onChange={event => edit({ text: event.target.value })}
              onKeyDown={event => {
                if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form.requestSubmit();
                }
              }} />
            <button className="ecoll-action" type="submit" aria-label="Send preview" disabled={!canSend}><Send size={18} /></button>
          </form>
        </div>
      </section>
    </div>
  );
}


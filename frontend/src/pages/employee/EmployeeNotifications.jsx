import {
  ArrowUpRight,
  Search,
  Undo2,
  Bell,
  CheckCheck,

  Clock3,
  FolderKanban,
  ListTodo,
  MessageSquare,

  X,
} from "lucide-react";

import { useState } from "react";
import { CollaborationHeader, CollaborationStats, ProjectSearch } from "./Collaboration";
import { useEmployee, employeeApi } from "./employeeApi";
import "./EmployeeNotifications.css";

const icons = { message: MessageSquare, deadline: Clock3, project: FolderKanban, task: ListTodo };

const filters = [
  ["all", "All"], ["unread", "Unread"], ["task", "Tasks"],
  ["message", "Messages"], ["project", "Projects"], ["deadline", "Deadlines"],
];

function destination(item) {
  if (item.type === "message") {
    return [`/employee/messages?project=${item.projectId}&channel=${item.channel}`, "Open chat"];
  }
  return ["/employee/projects/" + item.projectId, "View project"];
}

function notificationPeriod(item) {
  const today = new Date();
  const date = new Date(item.created).toDateString();
  if (date === today.toDateString()) return "Today";
  today.setDate(today.getDate() - 1);
  return date === today.toDateString() ? "Yesterday" : "Earlier";
}

function NotificationRow({ item, markRead, dismiss }) {
  const [href, action] = destination(item);
  const Icon = item.icon;
  return (
    <article className="en-row" data-type={item.type} data-unread={item.unread}>
      <div className="en-symbol"><Icon size={20} aria-hidden="true" /></div>
      <div className="en-title">
        <h4>{item.title}</h4>
        {item.unread && <span>New</span>}
      </div>
      <div className="en-meta">
        <small>{item.time}</small>
        <button className="en-dismiss" aria-label={"Dismiss " + item.title} onClick={() => dismiss(item.id)}>
          <X size={17} strokeWidth={2.2} />
          <span aria-hidden="true">Dismiss</span>
        </button>
      </div>
      <p>{item.message}</p>
      <div className="en-actions">
        <span><FolderKanban size={15} />{item.project}</span>
        <a href={href} onClick={async event => { event.preventDefault(); await markRead(item.id); location.assign(href); }}>{action} <ArrowUpRight size={14} /></a>
        {item.unread && (
          <button onClick={() => markRead(item.id)}>
            <CheckCheck size={16} /> Mark as read
          </button>
        )}
      </div>
    </article>
  );
}

export default function EmployeeNotifications() {
  const { notifications, projects, refresh } = useEmployee();
  const [error, setError] = useState("");
  const items = notifications.map(item => ({
    ...item, icon: icons[item.type] || Bell, time: new Date(item.created).toLocaleString(),
  }));
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [removed, setRemoved] = useState(null);
  const unread = items.filter(item => item.unread).length;
  const query = search.trim().toLowerCase();
  const visible = items.filter(item => {
    const matches = filter === "all" || (filter === "unread" ? item.unread : item.type === filter);
    return matches && `${item.title} ${item.project} ${item.message}`.toLowerCase().includes(query);
  });

  async function update(ids, dismiss) {
    setError("");
    try {
      await employeeApi("/notifications", "PATCH", { ids, dismiss });
      await refresh();
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    }
  }

  async function markRead(id) {
    await update(id === "all" ? items.map(item => item.id) : [id]);
    if (id === "all" && filter === "unread") setFilter("all");
  }

  async function dismiss(id) {
    if (await update([id], true)) setRemoved(items.find(item => item.id === id));
  }

  async function undo() {
    if (await update([removed.id], false)) setRemoved(null);
  }

  return (
    <div className="ed-page en-page">
      <CollaborationHeader title="Notifications" count={unread} unit="Unread" icon={Bell}
        action={
          <button className="ecoll-action" disabled={!unread} onClick={() => markRead("all")}>
            <CheckCheck size={17} /> {unread ? "Mark all as read" : "All caught up"}
          </button>
        }>
        Review task assignments, project updates and messages from your team.
      </CollaborationHeader>
      <CollaborationStats items={[
        ["All notifications", items.length, Bell, "wine"],
        ["Messages", items.filter(item => item.type === "message").length, MessageSquare, "indigo"],
        ["Deadlines", items.filter(item => item.type === "deadline").length, Clock3, "gold"],
        ["Assigned projects", projects.length, FolderKanban, "teal"],
      ]} />
      <section className="ed-card en-feed">
        {error && <p role="alert">{error}</p>}
        <div className="ed-heading">
          <h2>Recent notifications</h2>
          <label className="en-search">
            <Search size={16} aria-hidden="true" />
            <ProjectSearch value={search} onChange={setSearch} label="Search notifications" />
          </label>
        </div>
        <div className="en-filters" role="group" aria-label="Filter notifications">
          {filters.map(([value, label]) => (
            <button key={value} aria-pressed={value === filter} onClick={() => setFilter(value)}>
              {label}{value === "unread" && ` (${unread})`}
            </button>
          ))}
        </div>
        {removed && (
          <div className="en-undo" role="status">
            <span>Dismissed “{removed.title}”</span>
            <button onClick={undo}><Undo2 size={16} /> Undo</button>
          </div>
        )}
        {["Today", "Yesterday", "Earlier"].map(period => {
          const group = visible.filter(item => notificationPeriod(item) === period);
          if (!group.length) return null;
          return (
            <section key={period} className="en-group">
              <h3>{period} <span>{group.length}</span></h3>
              {group.map(item => (
                <NotificationRow key={item.id} item={item} markRead={markRead} dismiss={dismiss} />
              ))}
            </section>
          );
        })}
        {!visible.length && (
          <div className="en-empty" role="status">
            <Bell size={25} />
            <p>{items.length ? "No notifications match this view." : "No notifications left."}</p>
            {items.length > 0 && <button className="ecoll-action" onClick={() => {
              setSearch("");
              setFilter("all");
            }}>Show all</button>}
          </div>
        )}
      </section>
    </div>
  );
}

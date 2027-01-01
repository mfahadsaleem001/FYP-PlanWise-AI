import {
  ArrowUpRight,
  Search,
  Undo2,
  Bell,
  CheckCheck,
  CircleAlert,
  Clock3,
  FolderKanban,
  ListTodo,
  MessageSquare,
  ShieldCheck,
  X,
} from "lucide-react";

import { useState } from "react";
import { CollaborationHeader, CollaborationStats, ProjectSearch } from "./Collaboration";
import { projects } from "./collaborationPreview";
import "./EmployeeNotifications.css";

const previewNotifications = [

  {
    id: 1,
    projectId: 1,
    type: "task",
    title: "Task assigned to you",
    message:
      "Build Course Management API has been assigned to you in AI Learning Platform.",
    project: "AI Learning Platform",
    time: "12 minutes ago",
    unread: true,
    icon: ListTodo,
  },
  {
    id: 2,
    channel: "admin",
    projectId: 1,
    type: "message",
    title: "New message from Project Admin",
    message:
      "Please update the Course Management API progress before the next review.",
    project: "AI Learning Platform",
    time: "38 minutes ago",
    unread: true,
    icon: MessageSquare,
  },
  {
    id: 3,
    projectId: 1,
    type: "deadline",
    title: "Task deadline approaching",
    message:
      "The Course Management API is due tomorrow.",
    project: "AI Learning Platform",
    time: "2 hours ago",
    unread: true,
    icon: Clock3,
  },
  {
    id: 4,
    projectId: 1,
    type: "project",
    title: "Project milestone updated",
    message:
      "Development milestone progress has been updated to 68%.",
    project: "AI Learning Platform",
    time: "Yesterday",
    unread: false,
    icon: FolderKanban,
  },
  {
    id: 5,
    channel: "team",
    projectId: 1,
    type: "message",
    title: "New team message",
    message:
      "Sara Ahmed shared the latest dashboard design updates with the project team.",
    project: "AI Learning Platform",
    time: "Yesterday",
    unread: false,
    icon: MessageSquare,
  },
  {
    id: 6,
    projectId: 2,
    type: "task",
    title: "Task status updated",
    message:
      "The Checkout API Integration task has moved to In Progress.",
    project: "E-Commerce Marketplace",
    time: "Sep 14, 2026",
    unread: false,
    icon: ListTodo,
  },
  {
    id: 7,
    projectId: 2,
    type: "project",
    title: "Project assignment confirmed",
    message:
      "You are assigned as Backend Developer for E-Commerce Marketplace.",
    project: "E-Commerce Marketplace",
    time: "Sep 13, 2026",
    unread: false,
    icon: ShieldCheck,
  },
  {
    id: 8,
    projectId: 3,
    type: "deadline",
    title: "Upcoming project deadline",
    message:
      "Company Management Portal has a project deadline listed for December 12, 2026.",
    project: "Company Management Portal",
    time: "Sep 12, 2026",
    unread: false,
    icon: CircleAlert,
  },
];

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

// Older preview rows only have a display time. Always give them a group.
function notificationPeriod(item) {
  if (item.period === "Today" || item.period === "Yesterday") return item.period;
  if (item.time === "Yesterday") return "Yesterday";
  if (/^(today|just now|\d+ (minute|hour)s? ago)$/i.test(item.time)) return "Today";
  return "Earlier";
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
        <a href={href} onClick={() => markRead(item.id)}>{action} <ArrowUpRight size={14} /></a>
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
  const [readIds, setReadIds] = useState([]);
  const [hiddenIds, setHiddenIds] = useState([]);
  const items = previewNotifications
    .filter(item => !hiddenIds.includes(item.id))
    .map(item => ({ ...item, unread: item.unread && !readIds.includes(item.id) }));
  const [filter, setFilter] = useState("all");
  const [search, setSearch] = useState("");
  const [removed, setRemoved] = useState(null);
  const unread = items.filter(item => item.unread).length;
  const query = search.trim().toLowerCase();
  const visible = items.filter(item => {
    const matches = filter === "all" || (filter === "unread" ? item.unread : item.type === filter);
    return matches && `${item.title} ${item.project} ${item.message}`.toLowerCase().includes(query);
  });

  function markRead(id) {
    const ids = id === "all" ? items.map(item => item.id) : [id];
    setReadIds(current => [...new Set([...current, ...ids])]);
    if (id === "all" && filter === "unread") setFilter("all");
  }

  function dismiss(id) {
    setRemoved(items.find(item => item.id === id));
    setHiddenIds(current => [...current, id]);
  }

  function undo() {
    setHiddenIds(current => current.filter(id => id !== removed.id));
    setRemoved(null);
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
        ["Active projects", projects.length, FolderKanban, "teal"],
      ]} />
      <section className="ed-card en-feed">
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

import { useState } from "react";
import {
  ArrowLeft, ArrowUpRight, BriefcaseBusiness, CalendarDays, CheckCircle2,
  CircleDot, Clock3, Flag, MessageSquare, Users,
} from "lucide-react";
import { projects } from "./collaborationPreview";
import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeProjectDetails.css";

const milestones = [
  {
    title: "Requirements & Analysis",
    date: "Aug 28, 2026",
    status: "Completed",
    progress: 100,
  },
  {
    title: "UI/UX & Architecture",
    date: "Sep 05, 2026",
    status: "Completed",
    progress: 100,
  },
  {
    title: "Development",
    date: "Sep 06 – Oct 08, 2026",
    status: "In Progress",
    progress: 68,
  },
  {
    title: "Testing & QA",
    date: "Oct 09 – Oct 15, 2026",
    status: "Upcoming",
    progress: 0,
  },
  {
    title: "Deployment",
    date: "Oct 18, 2026",
    status: "Upcoming",
    progress: 0,
  },
];

const assignedTasks = [
  {
    title: "Implement Authentication API",
    priority: "High",
    status: "Completed",
    progress: 100,
    deadline: "Sep 12, 2026",
  },
  {
    title: "Build Course Management API",
    priority: "High",
    status: "In Progress",
    progress: 72,
    deadline: "Sep 20, 2026",
  },
  {
    title: "Integrate Learning Progress API",
    priority: "Medium",
    status: "In Progress",
    progress: 45,
    deadline: "Sep 28, 2026",
  },
  {
    title: "Prepare API Documentation",
    priority: "Medium",
    status: "Pending",
    progress: 0,
    deadline: "Oct 03, 2026",
  },
];

const activities = [
  {
    title: "Course Management API updated",
    detail: "Progress changed to 72%",
    time: "2 hours ago",
  },
  {
    title: "Development milestone updated",
    detail: "Milestone is currently 68% complete",
    time: "Yesterday",
  },
  {
    title: "Task assigned",
    detail: "Prepare API Documentation",
    time: "Sep 08, 2026",
  },
];


// Frontend preview only. Membership and progress come from the Team page fixtures.
const previews = {
  1: {
    phase: "Development",
    priority: "High",
    deadline: "Oct 18, 2026",
    description: "An intelligent learning platform that provides personalized learning paths, progress tracking, assessments, and AI-powered learning assistance.",
    tasks: assignedTasks,
    milestones,
    activity: activities,
  },
  2: {
    phase: "Development",
    priority: "Medium",
    deadline: "Nov 04, 2026",
    description: "A marketplace for browsing products, managing shopping carts and tracking orders from checkout to delivery.",
    tasks: [
      { title: "Review database schema", priority: "Medium", status: "Completed", progress: 100, deadline: "Sep 12, 2026" },
      { title: "Integrate the database", priority: "High", status: "In Progress", progress: 65, deadline: "Sep 25, 2026" },
      { title: "Checkout API integration", priority: "High", status: "In Progress", progress: 40, deadline: "Oct 08, 2026" },
    ],
    milestones: [
      { title: "Storefront design", date: "Sep 10, 2026", status: "Completed", progress: 100 },
      { title: "Development", date: "Oct 18, 2026", status: "In Progress", progress: 52 },
      { title: "QA and launch", date: "Nov 04, 2026", status: "Upcoming", progress: 0 },
    ],
    activity: [
      { title: "Checkout API integration started", detail: "Development in progress", time: "Sep 14, 2026" },
      { title: "Schema reviewed", detail: "Review completed", time: "Sep 12, 2026" },
    ],
  },
  3: {
    phase: "Planning",
    priority: "High",
    deadline: "Dec 12, 2026",
    description: "A central workspace for managing employee records, departmental requests and approval workflows.",
    tasks: [
      { title: "Review API documentation", priority: "High", status: "In Progress", progress: 35, deadline: "Sep 26, 2026" },
      { title: "Define access roles", priority: "Medium", status: "Pending", progress: 0, deadline: "Oct 02, 2026" },
    ],
    milestones: [
      { title: "Requirements and architecture", date: "Oct 05, 2026", status: "In Progress", progress: 18 },
      { title: "Portal development", date: "Nov 23, 2026", status: "Upcoming", progress: 0 },
      { title: "Testing and deployment", date: "Dec 12, 2026", status: "Upcoming", progress: 0 },
    ],
    activity: [
      { title: "Architecture discussion scheduled", detail: "Project admin", time: "Sep 18, 2026" },
      { title: "Documentation review assigned", detail: "Backend team", time: "Sep 16, 2026" },
    ],
  },
};

function Progress({ value }) {
  return (
    <div className="epd-progress">
      <div className="ed-track"><i style={{ width: value + "%" }} /></div>
      <strong>{value}%</strong>
    </div>
  );
}

function WorkList({ items, tasks = false }) {
  const [openOnly, setOpenOnly] = useState(false);
  const rows = openOnly ? items.filter(item => item.status !== "Completed") : items;
  return (
    <section className="ed-card">
      <div className="ed-heading">
        <h2>{tasks ? "Assigned tasks" : "Milestones"}</h2>
        {tasks ? (
          <button className="epd-filter" aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)}>
            {openOnly ? "Show all tasks" : "Open tasks only"}
          </button>
        ) : <small>{items.filter(item => item.status === "Completed").length} of {items.length} complete</small>}
      </div>
      {rows.map(item => {
        const Icon = item.status === "Completed" ? CheckCircle2 : item.progress ? CircleDot : Clock3;
        return (
          <div key={item.title} className="epd-work" data-status={item.status}>
            <Icon size={18} />
            <div>
              <strong>{item.title}</strong>
              <p>{tasks ? `Due ${item.deadline} · ${item.priority} priority` : item.date}</p>
              <Progress value={item.progress} />
            </div>
            <span>{item.status}</span>
          </div>
        );
      })}
      {!rows.length && <p>All tasks completed.</p>}
    </section>
  );
}

export default function EmployeeProjectDetails() {
  const id = window.location.pathname.split("/").filter(Boolean).at(-1);
  const project = projects.find(item => String(item.id) === id);
  const details = previews[id];
  const back = <a href="/employee/projects"><ArrowLeft size={16} /> Back to My Projects</a>;

  if (!project || !details) {
    return <div className="ed-page"><section className="ed-card ed-heading"><h1>Project not found</h1>{back}</section></div>;
  }

  const { phase, deadline, priority, description, milestones, tasks, activity } = details;
  const stats = [
    ["Current phase", phase, Flag, "wine"],
    ["Project deadline", deadline, CalendarDays, "indigo"],
    ["Your role", project.role, BriefcaseBusiness, "gold"],
    ["Team members", project.members.length, Users, "teal"],
  ];

  return (
    <div className="ed-page epd">
      <header className="planner-header">
        <div className="planner-date">
          <span>Progress</span>
          <strong>{project.progress}%</strong>
          <span>Complete</span>
        </div>
        <div className="planner-copy">
          <span>Project details</span>
          <h1>{project.name}</h1>
          <p>{project.type} · {project.status} · {priority} priority</p>
        </div>
        {back}
      </header>

      <section className="ed-stats" aria-label="Project summary">
        {stats.map(([label, value, Icon, tone], i) => (
          <div key={label} className="ed-card ed-stat" style={{ "--tone": `var(--ed-${tone})`, "--delay": i * 55 + "ms" }}>
            <Icon size={21} />
            <div><span>{label}</span><strong>{value}</strong></div>
          </div>
        ))}
      </section>

      <div className="epd-grid">
        <div className="epd-stack">
          <section className="ed-card epd-overview">
            <h2>Project overview</h2>
            <p>{description}</p>
            <Progress value={project.progress} />
          </section>
          <WorkList items={tasks} tasks />
          <WorkList items={milestones} />
        </div>
        <div className="epd-stack">
          <section className="ed-card">
            <div className="ed-heading">
              <h2>Project members</h2>
              <a href={"/employee/team?project=" + id}>View team <ArrowUpRight size={15} /></a>
            </div>
            {project.members.map(member => (
              <div className="epd-person" key={member.name}>
                <b>{member.initials}</b>
                <div><strong>{member.name}</strong><p>{member.role}</p></div>
                {member.current && <span>You</span>}
              </div>
            ))}
          </section>
          <section className="ed-card">
            <h2>Project messages</h2>
            <div className="epd-links">
              <a href={`/employee/messages?project=${id}&channel=admin`}><MessageSquare size={16} /> Project admin</a>
              <a href={`/employee/messages?project=${id}&channel=team`}><Users size={16} /> Team chat</a>
            </div>
          </section>
          <section className="ed-card">
            <h2>Recent activity</h2>
            {activity.map(item => (
              <div key={item.title} className="epd-event">
                <strong>{item.title}</strong>
                <p>{item.detail} · {item.time}</p>
              </div>
            ))}
          </section>
        </div>
      </div>
    </div>
  );
}

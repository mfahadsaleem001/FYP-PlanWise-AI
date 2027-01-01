import { useEmployee, displayDate } from "./employeeApi";
import { useState } from "react";
import {
  ArrowLeft, ArrowUpRight, BriefcaseBusiness, CalendarDays, CheckCircle2,
  CircleDot, Clock3, Flag, MessageSquare, Users,
} from "lucide-react";

import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeProjectDetails.css";

function Progress({ value }) {
  if (value == null) return null;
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
        <h2>{tasks ? "Assigned tasks" : "Weekly plans"}</h2>
        {tasks ? (
          <button className="epd-filter" aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)}>
            {openOnly ? "Show all tasks" : "Open tasks only"}
          </button>
        ) : <small>{items.filter(item => item.status === "Completed").length} of {items.length} complete</small>}
      </div>
      {rows.map(item => {
        const Icon = item.status === "Completed" ? CheckCircle2 : item.progress ? CircleDot : Clock3;
        return (
          <div key={item.id} className="epd-work" data-status={item.status}>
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
      {!rows.length && <p>{!items.length ? "Nothing assigned yet." : "All tasks completed."}</p>}
    </section>
  );
}

export default function EmployeeProjectDetails() {
  const { projects, notifications } = useEmployee();
  const id = window.location.pathname.split("/").filter(Boolean).at(-1);
  const project = projects.find(item => String(item.id) === id);

  const back = <a href="/employee/projects"><ArrowLeft size={16} /> Back to My Projects</a>;

  if (!project) {
    return <div className="ed-page"><section className="ed-card ed-heading"><h1>Project not found</h1>{back}</section></div>;
  }

  const { status: phase, priority, description } = project;
  const deadline = displayDate(project.deadline);
  const tasks = project.tasks.map(t => ({ ...t, deadline: displayDate(t.deadline) }));
  const milestones = project.plans.map(plan => {
    const group = tasks.filter(t => t.plan === plan.id);
    const progress = group.length ? Math.round(100 * group.filter(t => t.done).length / group.length) : null;
    return { id: plan.id, title: "Week of " + displayDate(plan.start), date: "Through " + displayDate(plan.end),
      status: progress === 100 ? "Completed" : group.length ? "Assigned" : "No tasks", progress };
  });
  const activity = notifications.filter(n => n.projectId === project.id).slice(0, 5)
    .map(n => ({ ...n, detail: n.message, time: displayDate(n.created) }));
  const stats = [
    ["Status", phase, Flag, "wine"],
    ["Last task due", deadline, CalendarDays, "indigo"],
    ["Your role", project.role, BriefcaseBusiness, "gold"],
    ["Team members", project.members.length, Users, "teal"],
  ];

  return (
    <div className="ed-page epd">
      <header className="planner-header">
        <div className="planner-date">
          <span>Progress</span>
          <strong>{project.progress == null ? "—" : project.progress + "%"}</strong>
          <span>Tasks done</span>
        </div>
        <div className="planner-copy">
          <span>Project details</span>
          <h1>{project.name}</h1>
          <p>{project.type} · {project.status} · Top open priority · {priority}</p>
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
              <div className="epd-person" key={member.id}>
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
            {!activity.length && <p>No recent updates.</p>}
            {activity.map(item => (
              <div key={item.id} className="epd-event">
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

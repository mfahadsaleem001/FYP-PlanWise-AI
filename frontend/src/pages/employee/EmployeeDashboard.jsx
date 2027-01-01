import { useEmployee, displayDate } from "./employeeApi";
import { useEffect, useState } from "react";
import {
  ArrowUpRight, CheckCircle2, Clock3, FolderKanban,
  ListTodo, MessageSquare, 
} from "lucide-react";
import PlannerHeader from "./PlannerHeader";
import "./EmployeeDashboard.css";

const total = values => values.reduce((sum, value) => sum + value, 0);
function dateLabel(offset, options = { month: "short", day: "numeric" }) {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return day.toLocaleDateString("en-US", options);
}

function Summary({ projects, workload, assigned }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame;
    function tick(now) {
      const fraction = reduced ? 1 : Math.min(1, Math.max(0, now - start) / 780);
      setProgress(1 - (1 - fraction) ** 3);
      if (fraction < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const cards = [
    ["Assigned projects", projects.length, FolderKanban, "var(--ed-wine)"],
    ["Assigned tasks", assigned, ListTodo, "var(--ed-indigo)"],
    ["In progress", workload[1].count, Clock3, "var(--ed-gold)"],
    ["Completed", workload[0].count, CheckCircle2, "var(--ed-teal)"],
  ];
  return (
    <section className="ed-stats" aria-label="Work summary">
      {cards.map(([label, value, Icon, color], i) => (
        <div key={label} className="ed-card ed-stat" style={{ "--tone": color, "--delay": i * 55 + "ms" }}>
          <Icon size={21} />
          <div><span>{label}</span><strong>{Math.round(value * progress)}</strong></div>
        </div>
      ))}
    </section>
  );
}

function CompletionChart({ completions }) {
  const [days, setDays] = useState(7);
  const [active, setActive] = useState(null);
  const values = completions.slice(-days);
  const peak = Math.ceil(Math.max(4, ...values) / 4) * 4;
  const x = i => 100 * i / (days - 1);
  const y = value => 100 - value * 100 / peak;
  const line = values.map((value, i) => {
    if (!i) return "M0 " + y(value);
    const mid = (x(i - 1) + x(i)) / 2;
    return `C${mid} ${y(values[i - 1])} ${mid} ${y(value)} ${x(i)} ${y(value)}`;
  }).join(" ");

  return (
    <section className="ed-card ed-trend">
      <div className="ed-heading">
        <h2>Completed tasks by last update</h2>
        <div className="ed-toggle" role="group" aria-label="Chart period">
          {[7, 14].map(period => (
            <button key={period} aria-pressed={days === period} onClick={() => {
              setActive(null);
              setDays(period);
            }}>{period} days</button>
          ))}
        </div>
      </div>
      <p>{active == null ? `${total(values)} tasks in the last ${days} days` :
        `${dateLabel(active + 1 - days)} · ${values[active]} completed`}</p>
      <div className="ed-plot" key={days} onMouseLeave={() => setActive(null)}>
        {Array.from({ length: 5 }, (_, i) => i * peak / 4).map(n => (
          <span key={n} style={{ top: y(n) + "%" }}><small>{n}</small></span>
        ))}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id="ed-fill" x1="0" y1="0" x2="0" y2="1">
              <stop stopColor="currentColor" stopOpacity=".24" />
              <stop offset="1" stopColor="currentColor" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d={line + " L100 100 H0 Z"} fill="url(#ed-fill)" />
          <path d={line} fill="none" stroke="currentColor" strokeWidth="3" vectorEffect="non-scaling-stroke" />
        </svg>
        {values.map((value, i) => {
          const offset = i + 1 - days;
          return (
            <div className="ed-point" key={i} style={{ left: x(i) + "%" }}>
              <button style={{ top: y(value) + "%", "--delay": 35 * i + "ms" }}
                aria-label={dateLabel(offset) + ", " + value + " completed"}
                onMouseEnter={() => setActive(i)} onFocus={() => setActive(i)}
                onClick={() => setActive(i)} onBlur={() => setActive(null)} />
              {(days === 7 || i % 2 === 1) && <small>{dateLabel(offset, days === 7 ? { weekday: "short" } : { day: "numeric" })}</small>}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Workload({ workload, assigned }) {
  if (!assigned) return <section className="ed-card"><h2>Task breakdown</h2><p>No tasks assigned yet.</p></section>;
  return (
    <section className="ed-card ed-work">
      <h2>Task breakdown</h2>
      <div className="ed-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {workload.map(({ label, count, color }, i) => {
            const previous = total(workload.slice(0, i).map(item => item.count));
            return <circle key={label} cx="60" cy="60" r="51" pathLength="100" stroke={color}
              strokeDasharray={`${Math.max(0, 100 * count / assigned - 1)} 100`} strokeDashoffset={-100 * previous / assigned} />;
          })}
        </svg>
        <strong>{Math.round(100 * workload[0].count / assigned)}%</strong>
        <span>Complete</span>
      </div>
      {workload.map(item => (
        <div key={item.label} className="ed-key">
          <i style={{ background: item.color }} />{item.label}<b>{item.count}</b>
        </div>
      ))}
    </section>
  );
}

function ProjectList({ items, tasks = false }) {
  return (
    <section className="ed-card">
      <div className="ed-heading">
        <h2>{tasks ? "Upcoming tasks" : "My projects"}</h2>
        <a href={tasks ? "/employee/calendar" : "/employee/projects"}>
          {tasks ? "Calendar" : "View all"} <ArrowUpRight size={15} />
        </a>
      </div>
      {!items.length && <p>{tasks ? "No open tasks." : "No projects assigned yet."}</p>}
      {items.slice(0, 4).map(item => (
        <a key={item.id} href={"/employee/projects/" + (tasks ? item.project.id : item.id)} className="ed-row">
          {tasks ? <Clock3 size={18} /> : <FolderKanban size={18} />}
          <div><strong>{tasks ? item.title : item.name}</strong>
            <span>{tasks ? item.project.name : item.status}</span>
          </div>
          <b>{tasks ? displayDate(item.deadline) : item.progress == null ? "No tasks" : item.progress + "% done"}</b>
        </a>
      ))}
    </section>
  );
}

export default function EmployeeDashboard() {
  const { projects, notifications } = useEmployee();
  const tasks = projects.flatMap(p => p.tasks.map(t => ({ ...t, project: p })));
  const pending = tasks.filter(t => !t.done && t.status !== "Cancelled").sort((a, b) => a.deadline.localeCompare(b.deadline));
  const next = pending[0];
  const done = tasks.filter(t => t.done);
  const started = pending.filter(t => t.status === "In Progress");
  const workload = [
    { label: "Completed", count: done.length, color: "var(--ed-wine)" },
    { label: "In progress", count: started.length, color: "var(--ed-gold)" },
    { label: "Pending", count: pending.length - started.length, color: "var(--ed-indigo)" },
  ];
  const assigned = total(workload.map(item => item.count));
  const completions = Array.from({ length: 14 }, (_, i) => {
    const date = new Date();
    date.setDate(date.getDate() + i - 13);
    return done.filter(task => new Date(task.updated).toDateString() === date.toDateString()).length;
  });
  return (
    <div className="ed-page">
      <PlannerHeader title="Work dashboard" label="Employee workspace">
        {next ? `Next task · ${next.title} · ${displayDate(next.deadline)}` : "No upcoming task deadlines."}
      </PlannerHeader>
      <Summary projects={projects} workload={workload} assigned={assigned} />
      <div className="ed-charts"><CompletionChart completions={completions} /><Workload workload={workload} assigned={assigned} /></div>
      <div className="ed-lists"><ProjectList items={projects} /><ProjectList tasks items={pending} /></div>
      <section className="ed-card">
        <div className="ed-heading">
          <h2>Recent activity</h2>
          <a href="/employee/messages">Messages <ArrowUpRight size={15} /></a>
        </div>
          {!notifications.length && <p>No recent updates.</p>}
          {notifications.slice(0, 4).map(item => (
            <a className="ed-row" key={item.id} href={item.channel
              ? `/employee/messages?project=${item.projectId}&channel=${item.channel}`
              : "/employee/projects/" + item.projectId}>
              <MessageSquare size={18} /><div><strong>{item.title}</strong><span>{item.project}</span></div>
              <b>{displayDate(item.created)}</b>
            </a>
          ))}
      </section>
    </div>
  );
}

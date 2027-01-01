import { useEffect, useState } from "react";
import {
  ArrowUpRight, CheckCircle2, Clock3, FolderKanban,
  ListTodo, MessageSquare, ShoppingBag, Building2, GraduationCap,
} from "lucide-react";
import PlannerHeader from "./PlannerHeader";
import "./EmployeeDashboard.css";

// Frontend preview. All totals and charts use the same sample workload.
const projects = [
  { id: 1, name: "AI Learning Platform", progress: 68, icon: GraduationCap, task: "Implement authentication API", due: 1 },
  { id: 2, name: "E-Commerce Marketplace", progress: 52, icon: ShoppingBag, task: "Integrate the database", due: 3 },
  { id: 3, name: "Company Management Portal", progress: 18, icon: Building2, task: "Review API documentation", due: 5 },
];

const completions = [1, 2, 0, 1, 2, 1, 1, 1, 3, 2, 4, 1, 2, 3];
const total = values => values.reduce((sum, value) => sum + value, 0);
const workload = [
  { label: "Completed", count: total(completions), color: "var(--ed-wine)" },
  { label: "In progress", count: 5, color: "var(--ed-teal)" },
  { label: "Pending", count: 3, color: "var(--ed-gold)" },
];
const assigned = total(workload.map(item => item.count));

function dateLabel(offset, options = { month: "short", day: "numeric" }) {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  return day.toLocaleDateString("en-US", options);
}

function Summary() {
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
    ["Active projects", projects.length, FolderKanban, "var(--ed-wine)"],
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

function CompletionChart() {
  const [days, setDays] = useState(7);
  const [active, setActive] = useState(null);
  const values = completions.slice(-days);
  const peak = Math.max(4, ...values);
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
        <h2>Tasks completed</h2>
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
        {Array.from({ length: peak + 1 }, (_, n) => (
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

function Workload() {
  return (
    <section className="ed-card ed-work">
      <h2>Task breakdown</h2>
      <div className="ed-ring">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          {workload.map(({ label, count, color }, i) => {
            const previous = total(workload.slice(0, i).map(item => item.count));
            return <circle key={label} cx="60" cy="60" r="51" pathLength="100" stroke={color}
              strokeDasharray={`${100 * count / assigned - 1} 100`} strokeDashoffset={-100 * previous / assigned} />;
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

function ProjectList({ tasks = false }) {
  return (
    <section className="ed-card">
      <div className="ed-heading">
        <h2>{tasks ? "Upcoming tasks" : "My projects"}</h2>
        <a href={tasks ? "/employee/calendar" : "/employee/projects"}>
          {tasks ? "Calendar" : "View all"} <ArrowUpRight size={15} />
        </a>
      </div>
      {projects.map(({ id, name, icon: Icon, progress, task, due }, i) => (
        <a key={id} href={"/employee/projects/" + id} className="ed-row"
          style={{ "--tone": workload[i].color, "--delay": 80 * i + "ms" }}>
          <Icon size={18} />
          <div>
            <strong>{tasks ? task : name}</strong>
            {tasks ? <span>{name}</span> :
              <div className="ed-track"><i style={{ width: progress + "%" }} /></div>}
          </div>
          <b>{tasks ? dateLabel(due) : progress + "%"}</b>
        </a>
      ))}
    </section>
  );
}

export default function EmployeeDashboard() {
  const next = projects.reduce((first, item) => item.due < first.due ? item : first);
  return (
    <div className="ed-page">
      <PlannerHeader title="Work dashboard" label="Employee workspace">
        Next deadline · {next.task} {next.due === 1 ? "due tomorrow" : "due " + dateLabel(next.due)}
      </PlannerHeader>
      <Summary />
      <div className="ed-charts"><CompletionChart /><Workload /></div>
      <div className="ed-lists"><ProjectList /><ProjectList tasks /></div>
      <section className="ed-card">
        <div className="ed-heading">
          <h2>Recent activity</h2>
          <a href="/employee/messages">Messages <ArrowUpRight size={15} /></a>
        </div>
        <a className="ed-row" href="/employee/messages">
          <MessageSquare size={18} /><div><strong>New message from your team</strong><span>AI Learning Platform</span></div><b>Today</b>
        </a>
        <a className="ed-row" href="/employee/projects/2">
          <CheckCircle2 size={18} /><div><strong>Database schema review completed</strong><span>E-Commerce Marketplace</span></div><b>Yesterday</b>
        </a>
      </section>
    </div>
  );
}

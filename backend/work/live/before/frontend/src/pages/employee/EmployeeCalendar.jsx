import { useEffect, useState } from "react";
import {
  ArrowUpRight, CalendarDays, CalendarCheck, ChevronLeft, ChevronRight,
  Flag, ListTodo, Milestone,
} from "lucide-react";
import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeCalendar.css";

const types = {
  task: { label: "Tasks", icon: ListTodo, color: "var(--ed-indigo)" },
  milestone: { label: "Milestones", icon: Milestone, color: "var(--ed-teal)" },
  deadline: { label: "Deadlines", icon: Flag, color: "var(--ed-gold)" },
};
const projectNames = ["AI Learning Platform", "E-Commerce Marketplace", "Company Management Portal"];
const weekdays = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const format = (date, options) => date.toLocaleDateString("en-US", options);
const fullDate = date => format(date, { dateStyle: "full" });

function shiftMonth(date, offset) {
  const year = date.getFullYear();
  const month = date.getMonth() + offset;
  const lastDay = new Date(year, month + 1, 0).getDate();
  return new Date(year, month, Math.min(date.getDate(), lastDay));
}

// Local preview only. Keep the original schedule and mirror the dashboard tasks.
function previewSchedule(today) {
  const relative = days => new Date(today.getFullYear(), today.getMonth(), today.getDate() + days);
  const september = day => new Date(2026, 8, day);
  const events = [
    [september(4), "API Integration", "task", 1],
    [september(8), "Database Integration", "task", 2],
    [september(11), "Sprint Review", "milestone", 1],
    [september(15), "Testing Preparation", "task", 3],
    [september(18), "Project Deadline", "deadline", 1],
    [september(22), "API Milestone", "milestone", 1],
    [september(25), "QA Review", "task", 2],
    [september(30), "Testing Milestone", "milestone", 3],
    [new Date(2026, 9, 18), "Project deadline", "deadline", 1],
    [new Date(2026, 10, 4), "Project deadline", "deadline", 2],
    [new Date(2026, 11, 12), "Project deadline", "deadline", 3],
    [relative(0), "Review sprint progress", "milestone", 1],
    [relative(1), "Implement authentication API", "task", 1],
    [relative(3), "Integrate the database", "task", 2],
    [relative(5), "Review API documentation", "task", 3],
    [relative(7), "Submit test report", "deadline", 2],
  ];
  return events.map(([date, title, type, project]) => ({ date, title, type, project }))
    .sort((a, b) => a.date - b.date);
}

function MonthStats({ events }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const start = performance.now();
    let frame;
    function tick(now) {
      const t = reduced ? 1 : Math.min(1, Math.max(0, now - start) / 700);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const cards = [
    { label: "Total events", icon: CalendarDays, color: "var(--ed-wine)", count: events.length },
    ...Object.entries(types).map(([type, info]) => ({
      ...info, count: events.filter(event => event.type === type).length,
    })),
  ];
  return (
    <section className="ed-stats" aria-label="Monthly schedule summary">
      {cards.map(({ label, icon: Icon, color, count }, i) => (
        <div key={label} className="ed-card ed-stat" style={{ "--tone": color, "--delay": i * 55 + "ms" }}>
          <Icon size={21} />
          <div><span>{label}</span><strong>{Math.round(count * progress)}</strong></div>
        </div>
      ))}
    </section>
  );
}

function MonthGrid({ selected, today, events, onSelect }) {
  const year = selected.getFullYear();
  const month = selected.getMonth();
  const first = new Date(year, month, 1);
  const start = (first.getDay() + 6) % 7;
  const length = new Date(year, month + 1, 0).getDate();
  const years = new Set([2026, 2027, year, today.getFullYear()]);
  for (let i = -5; i <= 5; i++) years.add(today.getFullYear() + i);

  return (
    <section className="ed-card ec-month" aria-label="Month view">
      <div className="ec-controls">
        <button aria-label="Previous month" onClick={() => onSelect(shiftMonth(selected, -1))}><ChevronLeft size={18} /></button>
        <select aria-label="Month" value={month} onChange={e => onSelect(shiftMonth(selected, Number(e.target.value) - month))}>
          {Array.from({ length: 12 }, (_, i) => (
            <option key={i} value={i}>{format(new Date(year, i, 1), { month: "long" })}</option>
          ))}
        </select>
        <select aria-label="Year" value={year} onChange={e => onSelect(shiftMonth(selected, (Number(e.target.value) - year) * 12))}>
          {[...years].sort((a, b) => a - b).map(value => <option key={value}>{value}</option>)}
        </select>
        <button aria-label="Next month" onClick={() => onSelect(shiftMonth(selected, 1))}><ChevronRight size={18} /></button>
      </div>
      <div className="ec-grid" key={first.getTime()}>
        {weekdays.map(day => <span key={day}>{day}</span>)}
        {Array.from({ length }, (_, i) => {
          const date = new Date(year, month, i + 1);
          const items = events.filter(event => event.date.getDate() === i + 1);
          return (
            <button key={i} style={{ gridColumnStart: i === 0 ? start + 1 : undefined }}
              aria-label={[fullDate(date), ...items.map(item => item.title)].join(", ")}
              aria-current={date.getTime() === today.getTime() ? "date" : undefined}
              aria-pressed={date.getTime() === selected.getTime()} onClick={() => onSelect(date)}>
              {i + 1}
              <span>{items.map(item => <i key={item.title} style={{ background: types[item.type].color }} />)}</span>
            </button>
          );
        })}
      </div>
      <div className="ec-legend">
        {Object.values(types).map(({ label, color }) => <span key={label}><i style={{ background: color }} />{label}</span>)}
      </div>
    </section>
  );
}

function Agenda({ selected, events, onSelect }) {
  const daily = events.filter(event => event.date.getTime() === selected.getTime());
  const next = events.filter(event => event.date > selected).slice(0, 4);
  return (
    <aside className="ed-card ec-agenda">
      <span className="ec-label">Selected day</span>
      <h2 aria-live="polite">{format(selected, { weekday: "long", day: "numeric", month: "short" })}</h2>
      {!daily.length && <p>No events scheduled.</p>}
      {daily.map(({ title, project, type }) => {
        const { icon: Icon, color } = types[type];
        return (
          <a className="ed-row" key={title} href={"/employee/projects/" + project} style={{ "--tone": color }}>
            <Icon size={17} /><div><strong>{title}</strong><span>{projectNames[project - 1]}</span></div>
            <ArrowUpRight size={15} />
          </a>
        );
      })}
      <h3>Upcoming schedule</h3>
      {!next.length && <p>No later events scheduled.</p>}
      {next.map(({ date, title, type, project }) => (
        <button className="ed-row" key={date.getTime() + title} onClick={() => onSelect(date)}>
          <time style={{ "--tone": types[type].color }}>
            {format(date, { month: "short" })}<b>{date.getDate()}</b>
          </time>
          <div><strong>{title}</strong><span>{projectNames[project - 1]}</span></div>
          <ChevronRight size={15} />
        </button>
      ))}
    </aside>
  );
}

export default function EmployeeCalendar() {
  const [today] = useState(() => new Date(new Date().setHours(0, 0, 0, 0)));
  const [selected, setSelected] = useState(today);
  const [schedule] = useState(() => previewSchedule(today));
  const month = format(selected, { month: "long", year: "numeric" });
  const events = schedule.filter(({ date }) =>
    date.getFullYear() === selected.getFullYear() && date.getMonth() === selected.getMonth()
  );

  return (
    <div className="ed-page ec-page">
      <header className="planner-header">
        <div className="planner-date">
          <span>{format(selected, { weekday: "long" })}</span>
          <strong>{selected.getDate()}</strong>
          <span>{format(selected, { month: "long" })}</span>
        </div>
        <div className="planner-copy">
          <span>Work schedule</span>
          <h1>Calendar</h1>
          <p>{month} · {events.length} scheduled {events.length === 1 ? "event" : "events"}</p>
        </div>
        <button className="ec-today" onClick={() => setSelected(today)}><CalendarCheck size={17} />Go to today</button>
      </header>
      <MonthStats events={events} key={month} />
      <div className="ec-body">
        <MonthGrid selected={selected} today={today} events={events} onSelect={setSelected} />
        <Agenda selected={selected} events={schedule} onSelect={setSelected} />
      </div>
    </div>
  );
}

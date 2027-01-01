import { useEmployee, displayDate } from "./employeeApi";
import { useEffect, useState } from "react";
import {
  ArrowRight, ChartNoAxesColumn, Clock3, Filter, Flag, FolderKanban,
  ListTodo, Search, Users,
} from "lucide-react";

import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeProjects.css";

function ProjectSummary() {
  const { projects } = useEmployee();
  const people = new Set(projects.flatMap(p => p.members.map(member => member.id)));
  const measured = projects.filter(p => p.progress != null);
  const [fraction, setFraction] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame;
    function tick(now) {
      const elapsed = reduced ? 1 : Math.min(1, Math.max(0, now - start) / 780);
      setFraction(1 - (1 - elapsed) ** 3);
      if (elapsed < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const count = status => projects.filter(project => project.status === status).length;
  const average = measured.reduce((sum, project) => sum + project.progress, 0) / (measured.length || 1);
  const cards = [
    ["In progress", count("In Progress"), Clock3, "wine"],
    ["Planning", count("Planning"), ListTodo, "indigo"],
    ["Team members", people.size, Users, "gold"],
    ["Avg. task progress", average, ChartNoAxesColumn, "teal", "%"],
  ];

  return (
    <section className="ed-stats" aria-label="All assigned projects">
      {cards.map(([label, value, Icon, tone, suffix], i) => (
        <div className="ed-card ed-stat" key={label}
          style={{ "--tone": `var(--ed-${tone})`, "--delay": i * 55 + "ms" }}>
          <Icon size={21} />
          <div><span>{label}</span><strong>{Math.round(value * fraction)}{suffix}</strong></div>
        </div>
      ))}
    </section>
  );
}

function ProjectCard({ project, index }) {
  const { id, name, type, status, priority, role, teamSize, deadline, progress } = project;
  const details = [
    ["Your role", role], ["Top open priority", priority], ["Team size", `${teamSize} members`], ["Last task due", displayDate(deadline)],
  ];
  return (
    <article className="ed-card employee-project-card" style={{ "--delay": index * 55 + "ms" }}>
      <div className="ep-title">
        <FolderKanban size={21} />
        <div><h3>{name}</h3><span>{type}</span></div>
        <b data-status={status}>{status}</b>
      </div>
      <dl>
        {details.map(([label, value]) => (
          <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
        ))}
      </dl>
      <div className="ep-footer">
        <div>
          <div className="ep-progress">Task progress <strong>{progress == null ? "No tasks" : progress + "%"}</strong></div>
          <div className="ed-track"><i style={{ width: (progress || 0) + "%" }} /></div>
        </div>
        <a href={`/employee/projects/${id}`} aria-label={`View details for ${name}`}>
          View details <ArrowRight size={16} />
        </a>
      </div>
    </article>
  );
}

export default function EmployeeProjects() {
  const { projects } = useEmployee();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [type, setType] = useState("");
  const [priorityOnly, setPriorityOnly] = useState(false);
  const [expanded, setExpanded] = useState(false);

  const query = search.trim().toLowerCase();
  const visible = projects.filter(project =>
    (!priorityOnly || project.priority === "High") &&
    (!status || project.status === status) &&
    (!type || project.type === type) &&
    `${project.name} ${project.type}`.toLowerCase().includes(query)
  );
  function reset() {
    setSearch("");
    setStatus("");
    setType("");
    setPriorityOnly(false);
  }

  return (
    <div className="ed-page employee-projects-page">
      <header className="planner-header">
        <div className="planner-date ep-total">
          <FolderKanban size={22} />
          <strong>{projects.length}</strong>
          <span>Assigned projects</span>
        </div>
        <div className="planner-copy">
          <span>Project workspace</span>
          <h1>My Projects</h1>
          <p>Track your responsibilities, deadlines and project progress.</p>
        </div>
        <button className="ep-priority" aria-pressed={priorityOnly} onClick={() => setPriorityOnly(!priorityOnly)}>
          <Flag size={16} /> {priorityOnly ? "All priorities" : "High priority only"}
        </button>
      </header>
      <ProjectSummary />
      <section className="ep-directory" aria-label="Project list">
        <div className="ep-toolbar">
          <h2>Project list <small aria-live="polite">{visible.length} of {projects.length}</small></h2>
          <label><Search size={17} />
            <input type="search" placeholder="Search projects or types" aria-label="Search projects or types"
              value={search} onChange={event => setSearch(event.target.value)} />
          </label>
          <button className="employee-projects-filter-button" aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}>
            <Filter size={16} /> Filters{status || type ? ` (${Number(!!status) + Number(!!type)})` : ""}
          </button>
        </div>
        {expanded && (
          <div className="ep-filters">
            <select id="employee-project-status" aria-label="Project status" value={status} onChange={event => setStatus(event.target.value)}>
              <option value="">All statuses</option>
              {[...new Set(projects.map(p => p.status))].map(item => <option key={item}>{item}</option>)}
            </select>
            <select aria-label="Project type" value={type} onChange={event => setType(event.target.value)}>
              <option value="">All types</option>
              {[...new Set(projects.map(project => project.type))].map(item => <option key={item}>{item}</option>)}
            </select>
            <button onClick={reset}>Reset all</button>
          </div>
        )}
        {visible.map((project, index) => <ProjectCard key={project.id} project={project} index={index} />)}
        {!visible.length && (
          <div className="ed-card ep-empty">
            <p>{projects.length ? "No projects match these filters." : "No projects assigned yet."}</p>
            <button onClick={reset}>Clear search and filters</button>
          </div>
        )}
      </section>
    </div>
  );
}

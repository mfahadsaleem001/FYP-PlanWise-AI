import { timeline } from "../../services/workspace";
import { useState } from "react";
import { FolderKanban, Users, Clock } from "lucide-react";

import { Page, Stats, Empty, Modal } from "./WorkspaceUI";
import { useWorkspace, money, date } from "../../services/workspace";
import "./Projects.css";

function duration(result) {
  if (!result) return "No estimate";
  if (result.estimated_days === null) return "No capacity";
  return timeline(result);
}

function StatusBadge({ status }) {
  const key = String(status ?? "").toLowerCase().replace(/[\s_]+/g, "-");
  return <span className={`pj-badge pj-${key}`}>{status}</span>;
}

function ProjectCard({ project, onView }) {
  const name = project.name || "Untitled project";

  return (
    <article className="pj-item">
      <div className="pj-item-top">
        <span className="pj-avatar">{name.charAt(0).toUpperCase()}</span>
        <StatusBadge status={project.status} />
      </div>

      <div>
        <h3>
          <a href={`/app/projects/${project.id}`}>{name}</a>
        </h3>
        <p>
          {project.type} · {date(project.created)}
        </p>
      </div>

      <div className="pj-figure">
        <span>Estimate</span>
        <strong>{money(project.result?.cost?.total_cost_pkr)}</strong>
      </div>

      <dl>
        <div>
          <dt>Estimated / available</dt>
          <dd>{duration(project.result)}</dd>
        </div>
        <div>
          <dt>Team</dt>
          <dd>{project.team?.length ?? 0}</dd>
        </div>
      </dl>

      <button type="button" onClick={() => onView(project.id)}>
        View summary
      </button>
    </article>
  );
}

function ProjectDetails({ project, close }) {
  const details = [
    ["Type", project.type],
    ["Created", date(project.created)],
    ["Estimate", money(project.result?.cost?.total_cost_pkr)],
    ["Estimated / available", duration(project.result)],
    ["Team members", project.team?.length ?? 0],
  ];

  return (
    <Modal title={project.name} close={close}>
      <div className="pj-detail">
        <StatusBadge status={project.status} />
        <p>{project.description || "No description provided."}</p>

        <dl>
          {details.map(([label, value]) => (
            <div key={label}>
              <dt>{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>

        <footer>
          <button type="button" onClick={close}>
            Close
          </button>
          <a href={`/app/projects/${project.id}`}>Full details</a>
        </footer>
      </div>
    </Modal>
  );
}

export default function Projects() {
  const { projects } = useWorkspace();
  const [term, setTerm] = useState("");
  const [type, setType] = useState("");
  const [selectedId, setSelectedId] = useState(null);

  const selected = projects.find((p) => p.id === selectedId);
  const types = [...new Set(projects.map((p) => p.type))];
  const search = term.trim().toLowerCase();
  const rows = projects.filter(
    (p) =>
      (!type || p.type === type) &&
      [p.name, p.description, p.type, p.status]
        .join(" ")
        .toLowerCase()
        .includes(search)
  );

  const stats = [
    ["Total projects", projects.length, FolderKanban],
    [
      "With assigned teams",
      projects.filter((p) => p.team?.length).length,
      Users,
    ],
    ["Estimates", projects.filter((p) => p.result).length, Clock],
  ];

  return (
    <Page
      title="Your projects"
      label="Project management"
      description="Search projects and review saved estimates."
      action={
        <a className="projects-new-btn" href="/app/estimate/new">
          + New estimate
        </a>
      }
    >
      <div className="pj-page">
        <Stats items={stats} />

        <div className="pj-bar">
          <div className="pj-chips" role="group" aria-label="Project type">
            {["", ...types].map((item) => (
              <button
                type="button"
                key={item}
                aria-pressed={type === item}
                onClick={() => setType(item)}
              >
                {item || "All types"}
              </button>
            ))}
          </div>
          <input
            type="search"
            aria-label="Search projects"
            placeholder="Search projects…"
            value={term}
            onChange={(e) => setTerm(e.target.value)}
          />
        </div>

        {rows.length === 0 ? (
          <Empty>{projects.length ? "No matching projects." : null}</Empty>
        ) : (
          <div className="pj-grid">
            {rows.map((project) => (
              <ProjectCard
                key={project.id}
                project={project}
                onView={setSelectedId}
              />
            ))}
          </div>
        )}
      </div>

      {selected && (
        <ProjectDetails project={selected} close={() => setSelectedId(null)} />
      )}
    </Page>
  );
}
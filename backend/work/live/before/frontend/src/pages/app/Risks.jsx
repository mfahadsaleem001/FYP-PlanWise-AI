import { useState } from "react";
import { Activity, AlertTriangle, ShieldCheck } from "lucide-react";

import { ScheduleInfo, Review } from "./EstimateView";
import { Page, Stats, Empty, Modal } from "./WorkspaceUI";
import { useWorkspace, query } from "../../services/workspace";
import "./Risks.css";

const HIGH_RISK = /high|critical/i;

function toneOf(level) {
  if (HIGH_RISK.test(level)) return "high";
  return /medium|moderate/i.test(level) ? "medium" : "low";
}

function downloadCsv(projects) {
  const csv = [
    "Project ID,Score,Level",
    ...projects.map((p) =>
      [p.id, p.result.risk.risk_score, p.result.risk.risk_level].join(",")
    ),
  ].join("\n");

  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = "risks.csv";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function RiskCard({ project, onDetails }) {
  const { risk } = project.result;

  return (
    <article className={`lw-panel uw-tile risk-card risk-${toneOf(risk.risk_level)}`}>
      <footer>
        <h2>{project.name}</h2>
        <strong>
          {risk.risk_level} · {risk.risk_score}/100
        </strong>
      </footer>
      <p>{risk.reasons[0]}</p>
      <footer>
        <a href={`/app/recommendations?project=${project.id}`}>
          Mitigation plan
        </a>
        <button type="button" onClick={() => onDetails(project.id)}>
          Details
        </button>
      </footer>
    </article>
  );
}

function RiskDetails({ project, close }) {
  const { risk } = project.result;
  const tone = toneOf(risk.risk_level);

  return (
    <Modal title={project.name} close={close}>
      <div className={`risk-detail risk-${tone}`}>
        <section className="risk-score">
          <div className="risk-score-head">
            <div>
              <span>Weighted risk score</span>
              <strong>
                {risk.risk_score}
                <small> / 100</small>
              </strong>
            </div>
            <em>{risk.risk_level}</em>
          </div>
          <meter
            aria-label="Weighted risk score"
            min={0}
            max={100}
            value={risk.risk_score}
          />
        </section>

        <section className="risk-section">
          <h3>Schedule</h3>
          <ScheduleInfo result={project.result} />
        </section>

        <section className="risk-section">
          <h3>Risk review</h3>
          <Review project={project} />
        </section>

        <footer className="risk-actions">
          <button type="button" onClick={close}>
            Close
          </button>
          <a href={`/app/projects/${project.id}`}>Open project</a>
        </footer>
      </div>
    </Modal>
  );
}

export default function Risks() {
  const { projects } = useWorkspace();
  const [term, setTerm] = useState("");
  const [level, setLevel] = useState("");
  const [selectedId, setSelectedId] = useState(() => Number(query("project")));

  const assessed = projects.filter((p) => p.result);
  const selected = assessed.find((p) => p.id === selectedId);
  const levels = [...new Set(assessed.map((p) => p.result.risk.risk_level))];
  const rows = assessed.filter(
    (p) =>
      (!level || p.result.risk.risk_level === level) &&
      p.name.toLowerCase().includes(term.trim().toLowerCase())
  );

  const highCount = assessed.filter((p) =>
    HIGH_RISK.test(p.result.risk.risk_level)
  ).length;
  const reviewedCount = assessed.reduce(
    (total, p) => total + (p.completed?.length ?? 0),
    0
  );

  return (
    <Page
      title="Project risks"
      label="Risk analysis"
      description="Review risk factors and mitigation steps for each estimate."
      action={
        <button
          type="button"
          className="risk-export-button"
          disabled={!rows.length}
          onClick={() => downloadCsv(rows)}
        >
          Export CSV
        </button>
      }
    >
      <Stats
        items={[
          ["Assessed", assessed.length, Activity],
          ["High or critical", highCount, AlertTriangle],
          ["Reviewed actions", reviewedCount, ShieldCheck],
        ]}
      />

      <div className="lw-tools risk-toolbar">
        <input
          type="search"
          placeholder="Search projects…"
          aria-label="Search risks"
          value={term}
          onChange={(e) => setTerm(e.target.value)}
        />
        <select
          aria-label="Risk level"
          value={level}
          onChange={(e) => setLevel(e.target.value)}
        >
          <option value="">All risk levels</option>
          {levels.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </div>

      {!rows.length && (
        <Empty>{assessed.length ? "No matching risks." : null}</Empty>
      )}

      <div className="risk-list">
        {rows.map((project) => (
          <RiskCard
            key={project.id}
            project={project}
            onDetails={setSelectedId}
          />
        ))}
      </div>

      {selected && (
        <RiskDetails project={selected} close={() => setSelectedId(null)} />
      )}
    </Page>
  );
}
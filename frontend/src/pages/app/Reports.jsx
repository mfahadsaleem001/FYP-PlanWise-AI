import { displayBreakdown, hours, timeline } from "../../services/workspace";
import { useMemo, useState } from "react";
import {
  Eye,
  FileText,
  Download,
  X,
  CalendarDays,
  Wallet,
  Clock3,
} from "lucide-react";

import { Page, Modal, Empty, Costs } from "./WorkspaceUI";
import { useWorkspace, money, date } from "../../services/workspace";
import "./Reports.css";

/* =========================================
   HELPER FUNCTIONS
========================================= */

function requirementBullets(description) {
  if (!description || typeof description !== "string") return [];

  return description
    .split(/\n|•/)
    .map((item) => item.trim().replace(/^[-*]\s*/, ""))
    .filter(Boolean);
}

function safeValue(value, fallback = "Not available") {
  return value !== undefined && value !== null && value !== ""
    ? value
    : fallback;
}

function getTotalCost(result) {
  return (
    result?.cost?.total_cost_pkr ??
    result?.cost?.total ??
    result?.total_cost ??
    null
  );
}

function mitigationText(item) {
  return typeof item === "string"
    ? item
    : item.title || item.description || "Recommendation";
}

function escapeHtml(text) {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function download(project, format) {
  const result = project?.result || {};
  const risk = result.risk || {};
  const breakdown = displayBreakdown(result.cost);
  const requirements = requirementBullets(project.description || "");

  const content = [
    "PROJECT ESTIMATE REPORT",
    "=======================",
    "",
    `Project: ${safeValue(project.name)}`,
    `Type: ${safeValue(project.type)}`,
    `Date: ${date(project.created)}`,
    "",
    "PROJECT OVERVIEW",
    "----------------",
    `Tentative cost: ${money(getTotalCost(result))}`,
    `Estimated duration: ${result.estimated_days == null ? "Schedule blocked" : result.estimated_days + " days"}`,
    ...(result.available_days == null ? [] : [`Available duration: ${result.available_days} days`]),
    `Pricing: ${result.cost_category} (limited verified data)`,
    `Effort: ${hours(result.estimated_hours)} hours · ${Number(result.person_days).toFixed(1)} person-days`,
    `Technologies: ${result.technologies.join(", ")}`,
    `Team Members: ${project.team?.length || 0}`,
    `Status: ${safeValue(project.status)}`,
    "",
    "PROJECT REQUIREMENTS",
    "--------------------",
    ...(requirements.length
      ? requirements.map((item) => `- ${item}`)
      : ["No requirements available"]),
    "",
    "COST BREAKDOWN",
    "--------------",
    ...Object.entries(breakdown).map(
      ([key, amount]) => `${key.replaceAll("_", " ")}: ${money(amount)}`
    ),
    "",
    "RISK ASSESSMENT",
    "---------------",
    `Risk Level: ${safeValue(risk.risk_level)}`,
    `Risk Score: ${safeValue(risk.risk_score)}`,
    "",
    "Risk Factors:",
    ...(risk.reasons?.length
      ? risk.reasons.map((item) => `- ${item}`)
      : ["- No risk factors available"]),
    "",
    "RECOMMENDATIONS",
    "---------------",
    ...(risk.mitigations?.length
      ? risk.mitigations.map((item) => `- ${mitigationText(item)}`)
      : ["No recommendations available"]),
  ].join("\n");

  const filename = `${project.name || "project"}-report`;

  if (format === "TXT") {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = `${filename}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    return;
  }

  if (format === "PDF") {
    const printWindow = window.open("", "_blank");

    if (!printWindow) {
      alert("Please allow pop-ups to download the PDF report.");
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${escapeHtml(filename)}</title>
          <style>
            body { font-family: Arial, sans-serif; padding: 40px; color: #252831; line-height: 1.65; }
            h1 { font-size: 23px; color: #8b2635; border-bottom: 2px solid #8b2635; padding-bottom: 12px; }
            pre { font-family: Arial, sans-serif; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
            @media print { body { padding: 15px; } }
          </style>
        </head>
        <body>
          <h1>Project Estimate Report</h1>
          <pre>${escapeHtml(content)}</pre>
          <script>window.onload = () => window.print();</script>
        </body>
      </html>
    `);

    printWindow.document.close();
  }
}

/* =========================================
   REPORTS COMPONENT
========================================= */

export default function Reports() {
  const { projects = [] } = useWorkspace();

  const [id, setId] = useState(null);
  const [search, setSearch] = useState("");

  // Only projects with generated estimates
  const reports = projects.filter((project) => project?.result);

  const active = reports.find((project) => String(project.id) === String(id));

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();

    if (!term) return reports;

    return reports.filter((project) =>
      `${project.name || ""} ${project.type || ""} ${project.status || ""} ${project.description || ""}`
        .toLowerCase()
        .includes(term)
    );
  }, [reports, search]);

  const result = active?.result || {};
  const risk = result.risk || {};
  const requirements = requirementBullets(active?.description || "");
  const costBreakdown = result.cost?.breakdown || {};

  return (
    <Page
      title="Reports"
      label="PROJECT MANAGEMENT"
      description="Review project estimates and assessment reports."
    >
      <div className="lw-panel reports-page">
        <div className="reports-toolbar">
          <div>
            <h2>Project reports</h2>
            <p>Review project estimates and download reports.</p>
          </div>

          <input
            type="search"
            placeholder="Search reports..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>

        {filtered.length === 0 ? (
          <Empty>
            {reports.length === 0
              ? "No saved estimates found. Create an estimate to generate a report."
              : "No matching reports found. Try another search."}
          </Empty>
        ) : (
          <div className="reports-list">
            {filtered.map((project) => (
              <div className="reports-list-item" key={project.id}>
                <div className="reports-list-info">
                  <div className="reports-list-icon">
                    <FileText size={20} />
                  </div>

                  <div>
                    <h3>{project.name || "Untitled project"}</h3>
                    <p>
                      {project.type || "Project estimate"}
                      {" · "}
                      {date(project.created)}
                    </p>
                  </div>
                </div>

                <div className="reports-list-actions">
                  <span className="reports-status">
                    {project.status || "Completed"}
                  </span>

                  <button
                    type="button"
                    className="primary"
                    onClick={() => setId(project.id)}
                  >
                    <Eye size={16} />
                    Preview
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* PREVIEW POPUP */}
      {active && (
        <Modal
          title="Estimate report"
          variant="ev-report"
          close={() => setId(null)}
        >
          <div className="ev-scroll ev-report-modal">
            <section className="ev-report-hero">
              <div className="ev-report-hero-top">
                <div>
                  <span className="ev-report-eyebrow">
                    PROJECT ESTIMATE REPORT
                  </span>
                  <h2>{active.name || "Untitled project"}</h2>
                  <p>{active.type || "Project estimate"}</p>
                </div>
              </div>

              <div className="ev-report-meta">
                <span>
                  <FileText size={14} />
                  Project report
                </span>
                <span>
                  <CalendarDays size={14} />
                  {date(active.created)}
                </span>
              </div>
            </section>

            <section className="ev-report-kpi-row">
              <div className="ev-report-kpi">
                <span>Tentative cost · {result.cost_category}</span>
                <strong>{money(getTotalCost(result))}</strong>
              </div>
              <div className="ev-report-kpi">
                <span>Project duration</span>
                <strong>{timeline(result)}</strong>
              </div>
              <div className="ev-report-kpi">
                <span>Team members</span>
                <strong>{active.team?.length || 0}</strong>
              </div>
              <div className="ev-report-kpi">
                <span>Risk level</span>
                <strong>{safeValue(risk.risk_level, "Not assessed")}</strong>
              </div>
            </section>

            <section className="ev-report-panel">
              <div className="ev-report-panel-heading">
                <div className="ev-report-panel-icon">
                  <Wallet size={17} />
                </div>
                <div>
                  <h3>Cost breakdown</h3>
                  <p>Based on task effort and work type. Verified cost data is limited.</p>
                </div>
              </div>

              {Object.keys(costBreakdown).length > 0 ? (
                <Costs result={result} />
              ) : (
                <p className="ev-report-muted">
                  No detailed cost breakdown available.
                </p>
              )}
            </section>

            {result.estimated_days !== undefined && (
              <section className="ev-report-delivery">
                <div className="ev-report-delivery-icon">
                  <Clock3 size={18} />
                </div>
                <div>
                  <span className="ev-report-eyebrow">
                    DELIVERY INFORMATION
                  </span>
                  <h3>Estimated delivery</h3>
                  <p>
                    {result.estimated_days === null
                      ? "No available delivery capacity"
                      : `${result.estimated_days} days`}
                  </p>
                </div>
              </section>
            )}

            <div className="ev-report-sections">
              <section className="ev-report-block">
                <div className="ev-report-block-head">
                  <span className="ev-report-eyebrow">PROJECT DETAILS</span>
                  <h3>Project requirements</h3>
                  <p>Overview of the requirements provided for this project.</p>
                </div>

                {requirements.length > 0 ? (
                  <ul className="ev-report-list">
                    {requirements.map((item, index) => (
                      <li key={index}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="ev-report-muted">
                    No project requirements have been provided.
                  </p>
                )}
              </section>

              <section className="ev-report-block">
                <div className="ev-report-block-head">
                  <span className="ev-report-eyebrow">PROJECT ASSESSMENT</span>
                  <h3>Risk review and recommendations</h3>
                  <p>Review of potential project risks and suggested actions.</p>
                </div>

                <div className="ev-report-subblock">
                  <h4>
                    Risk assessment
                    {risk.risk_level ? ` · ${risk.risk_level}` : ""}
                    {risk.risk_score !== undefined
                      ? ` (${risk.risk_score}/100)`
                      : ""}
                  </h4>

                  <p className="ev-report-note">
                    Planning index based on requirements, schedule and
                    staffing. This score is not a probability.
                  </p>

                  {risk.reasons?.length > 0 ? (
                    <ul className="ev-report-list">
                      {risk.reasons.map((reason, index) => (
                        <li key={index}>{reason}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ev-report-muted">
                      No specific risk factors available.
                    </p>
                  )}
                </div>

                <div className="ev-report-subblock">
                  <h4>Recommendations</h4>

                  {risk.mitigations?.length > 0 ? (
                    <ul className="ev-report-list">
                      {risk.mitigations.map((item, index) => (
                        <li key={index}>
                          {mitigationText(item)}
                          {typeof item === "object" && item?.completed && (
                            <span className="ev-report-completed">
                              Completed
                            </span>
                          )}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="ev-report-muted">
                      No recommendations available.
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>

          <footer className="ev-report-footer">
            <button
              type="button"
              className="ev-report-close"
              onClick={() => setId(null)}
            >
              <X size={16} />
              Close
            </button>

            <div className="lw-tools">
              <button type="button" onClick={() => download(active, "TXT")}>
                <FileText size={15} />
                TXT
              </button>
              <button
                type="button"
                className="primary"
                onClick={() => download(active, "PDF")}
              >
                <Download size={15} />
                Download PDF
              </button>
            </div>
          </footer>
        </Modal>
      )}
    </Page>
  );
}
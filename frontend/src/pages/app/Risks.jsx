import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  CircleAlert,
  Cpu,
  Database,
  Download,
  FileWarning,
  Filter,
  Search,
  ShieldAlert,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";

import "./Risks.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const INITIAL_RISKS = [
  {
    id: 1,
    title: "Insufficient Development Capacity",
    category: "Resource Availability",
    severity: "High",
    probability: "High",
    status: "Open",
    owner: "Tech Lead",
    scheduleImpact: "+2 to 3 weeks delay",
    impact:
      "Project timeline may increase due to limited development capacity.",
    mitigation:
      "Allocate additional resources or adjust the development schedule.",
    project: "AI Learning Platform",
    icon: Users,
  },
  {
    id: 2,
    title: "ML Model Integration Complexity",
    category: "Technical",
    severity: "Medium",
    probability: "Medium",
    status: "In Progress",
    owner: "ML Engineer",
    scheduleImpact: "+1 to 2 weeks effort",
    impact:
      "Integration between the trained ML model and application services may require additional development effort.",
    mitigation:
      "Define a clear ML inference interface and perform integration testing early.",
    project: "AI Learning Platform",
    icon: Cpu,
  },
  {
    id: 3,
    title: "Requirement Changes",
    category: "Requirements",
    severity: "Medium",
    probability: "Medium",
    status: "Open",
    owner: "Product Manager",
    scheduleImpact: "+1 week scope shift",
    impact:
      "Changes in project requirements may increase development effort and affect planned milestones.",
    mitigation:
      "Finalize core requirements early and maintain controlled change management.",
    project: "E-Commerce Marketplace",
    icon: FileWarning,
  },
  {
    id: 4,
    title: "Data Quality Risk",
    category: "Data / ML",
    severity: "Medium",
    probability: "Low",
    status: "Open",
    owner: "Data Specialist",
    scheduleImpact: "+4 to 7 days prep",
    impact:
      "Poor-quality historical data can reduce the reliability of ML-based estimates.",
    mitigation:
      "Validate, clean, and continuously review the historical project dataset.",
    project: "AI Learning Platform",
    icon: Database,
  },
];

function resolveGlobalTheme() {
  const docTheme = document.documentElement.getAttribute("data-theme");
  if (docTheme === "dark" || docTheme === "light") {
    return docTheme;
  }

  const saved =
    localStorage.getItem(THEME_STORAGE_KEY) ||
    localStorage.getItem(ADMIN_THEME_STORAGE_KEY);

  if (saved === "dark" || saved === "light") {
    return saved;
  }

  if (
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }

  return "light";
}

function Risks() {
  const [globalTheme, setGlobalTheme] = useState(() => resolveGlobalTheme());
  const [risks, setRisks] = useState(INITIAL_RISKS);
  const [selectedRisk, setSelectedRisk] = useState(null);
  const [showFilter, setShowFilter] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [severityFilter, setSeverityFilter] = useState("All");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [projectFilter, setProjectFilter] = useState("All");

  useEffect(() => {
    const syncGlobalTheme = () => {
      setGlobalTheme(resolveGlobalTheme());
    };

    syncGlobalTheme();

    const observer = new MutationObserver(syncGlobalTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });

    window.addEventListener("storage", syncGlobalTheme);

    const mediaQuery = window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
    if (mediaQuery) {
      mediaQuery.addEventListener("change", syncGlobalTheme);
    }

    return () => {
      observer.disconnect();
      window.removeEventListener("storage", syncGlobalTheme);
      if (mediaQuery) {
        mediaQuery.removeEventListener("change", syncGlobalTheme);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedRisk) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setSelectedRisk(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedRisk]);

  const highRisks = useMemo(
    () => risks.filter((risk) => risk.severity === "High").length,
    [risks]
  );

  const mediumRisks = useMemo(
    () => risks.filter((risk) => risk.severity === "Medium").length,
    [risks]
  );

  const lowRisks = useMemo(
    () => risks.filter((risk) => risk.severity === "Low").length,
    [risks]
  );

  const mitigatedCount = useMemo(
    () => risks.filter((risk) => risk.status === "Mitigated").length,
    [risks]
  );

  const categories = useMemo(
    () => ["All", ...new Set(risks.map((risk) => risk.category))],
    [risks]
  );

  const projects = useMemo(
    () => ["All", ...new Set(risks.map((risk) => risk.project))],
    [risks]
  );

  const filteredRisks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return risks.filter((risk) => {
      const matchesSearch =
        !q ||
        risk.title.toLowerCase().includes(q) ||
        risk.category.toLowerCase().includes(q) ||
        risk.project.toLowerCase().includes(q) ||
        risk.owner.toLowerCase().includes(q) ||
        risk.impact.toLowerCase().includes(q);

      const matchesSeverity =
        severityFilter === "All" || risk.severity === severityFilter;

      const matchesCategory =
        categoryFilter === "All" || risk.category === categoryFilter;

      const matchesProject =
        projectFilter === "All" || risk.project === projectFilter;

      return (
        matchesSearch &&
        matchesSeverity &&
        matchesCategory &&
        matchesProject
      );
    });
  }, [risks, searchQuery, severityFilter, categoryFilter, projectFilter]);

  const handleToggleMitigationStatus = (riskId) => {
    setRisks((prev) =>
      prev.map((item) => {
        if (item.id !== riskId) return item;
        const nextStatus =
          item.status === "Mitigated" ? "Open" : "Mitigated";
        const updated = { ...item, status: nextStatus };
        if (selectedRisk && selectedRisk.id === riskId) {
          setSelectedRisk(updated);
        }
        return updated;
      })
    );
  };

  const handleExportCsv = () => {
    const headers = [
      "ID",
      "Title",
      "Category",
      "Project",
      "Severity",
      "Probability",
      "Status",
      "Owner",
      "Schedule Impact",
    ];
    const rows = filteredRisks.map((r) => [
      r.id,
      `"${r.title.replace(/"/g, '""')}"`,
      `"${r.category.replace(/"/g, '""')}"`,
      `"${r.project.replace(/"/g, '""')}"`,
      r.severity,
      r.probability,
      r.status,
      `"${r.owner.replace(/"/g, '""')}"`,
      `"${r.scheduleImpact.replace(/"/g, '""')}"`,
    ]);

    const csvContent =
      "data:text/csv;charset=utf-8," +
      [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");

    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", "planwise-project-risks.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const handleViewRisk = (risk) => {
    setSelectedRisk(risk);
  };

  const closeRiskDetails = () => {
    setSelectedRisk(null);
  };

  const clearFilters = () => {
    setSearchQuery("");
    setSeverityFilter("All");
    setCategoryFilter("All");
    setProjectFilter("All");
  };

  const activeSelectedRisk = useMemo(() => {
    if (!selectedRisk) return null;
    return risks.find((r) => r.id === selectedRisk.id) || selectedRisk;
  }, [risks, selectedRisk]);

  return (
    <div
      className={`risks-page theme-${globalTheme}`}
      data-theme={globalTheme}
    >
      {/* =====================================================
          PAGE HEADER
      ===================================================== */}
      <div
        className="risks-header risks-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="risks-eyebrow">RISK ANALYSIS</span>
          <h1>Project Risks</h1>
          <p>
            Review identified project risks, their potential impact, and
            recommended mitigation strategies.
          </p>
        </div>

        <div className="risk-header-actions">
          <button
            type="button"
            className="risk-export-button"
            onClick={handleExportCsv}
          >
            <Download size={16} />
            <span>Export CSV</span>
          </button>

          <div className="risk-filter-wrapper">
            <button
              type="button"
              className={`risk-filter-button ${showFilter ? "active" : ""}`}
              onClick={() => setShowFilter((prev) => !prev)}
            >
              <Filter size={17} />
              <span>Filter Risks</span>
            </button>

            {showFilter && (
              <div className="risk-filter-panel">
                <div className="risk-filter-panel-header">
                  <div>
                    <strong>Filter Risks</strong>
                    <span>Narrow the risk register</span>
                  </div>

                  <button
                    type="button"
                    className="risk-filter-close"
                    onClick={() => setShowFilter(false)}
                    aria-label="Close filters"
                  >
                    <X size={15} />
                  </button>
                </div>

                <div className="risk-filter-field">
                  <label>Severity</label>
                  <select
                    value={severityFilter}
                    onChange={(event) => setSeverityFilter(event.target.value)}
                  >
                    <option value="All">All Severities</option>
                    <option value="High">High</option>
                    <option value="Medium">Medium</option>
                    <option value="Low">Low</option>
                  </select>
                </div>

                <div className="risk-filter-field">
                  <label>Category</label>
                  <select
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    {categories.map((category) => (
                      <option key={category} value={category}>
                        {category === "All" ? "All Categories" : category}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="risk-filter-actions">
                  <button
                    type="button"
                    className="risk-filter-clear"
                    onClick={clearFilters}
                  >
                    Clear
                  </button>

                  <button
                    type="button"
                    className="risk-filter-apply"
                    onClick={() => setShowFilter(false)}
                  >
                    Done
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* =====================================================
          RISK OVERVIEW
      ===================================================== */}
      <section className="risk-overview">
        <div
          className="risk-summary-card total risks-anim-card"
          style={{ "--card-delay": "55ms" }}
        >
          <div className="risk-summary-icon">
            <AlertTriangle size={22} />
          </div>
          <div>
            <span>Total Risks</span>
            <strong>{risks.length}</strong>
          </div>
        </div>

        <div
          className="risk-summary-card high risks-anim-card"
          style={{ "--card-delay": "105ms" }}
        >
          <div className="risk-summary-icon">
            <ShieldAlert size={22} />
          </div>
          <div>
            <span>High Risk</span>
            <strong>{highRisks}</strong>
          </div>
        </div>

        <div
          className="risk-summary-card medium risks-anim-card"
          style={{ "--card-delay": "155ms" }}
        >
          <div className="risk-summary-icon">
            <CircleAlert size={22} />
          </div>
          <div>
            <span>Medium Risk</span>
            <strong>{mediumRisks}</strong>
          </div>
        </div>

        <div
          className="risk-summary-card low risks-anim-card"
          style={{ "--card-delay": "205ms" }}
        >
          <div className="risk-summary-icon">
            <ShieldCheck size={22} />
          </div>
          <div>
            <span>Low / Mitigated</span>
            <strong>
              {lowRisks} / {mitigatedCount}
            </strong>
          </div>
        </div>
      </section>

      {/* =====================================================
          RESOURCE AVAILABILITY NOTICE
      ===================================================== */}
      <section
        className="resource-risk-banner risks-anim-card"
        style={{ "--card-delay": "180ms" }}
      >
        <div className="resource-risk-icon">
          <Users size={24} />
        </div>

        <div className="resource-risk-content">
          <div className="resource-risk-heading">
            <div>
              <span>RESOURCE AVAILABILITY</span>
              <h3>Development capacity requires attention</h3>
            </div>

            <span className="severity-badge high">High Risk</span>
          </div>

          <p>
            The current project requires additional development capacity.
            Resource gaps may affect the planned timeline if additional resources
            are not allocated.
          </p>

          <div className="resource-risk-stats">
            <div>
              <span>Required</span>
              <strong>4</strong>
            </div>

            <div>
              <span>Available</span>
              <strong>2</strong>
            </div>

            <div>
              <span>Resource Gap</span>
              <strong>2</strong>
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================
          RISK LIST & SEARCH BAR
      ===================================================== */}
      <section
        className="risk-list-section risks-anim-enter"
        style={{ "--section-delay": "200ms" }}
      >
        <div className="risk-list-header">
          <div>
            <span className="section-label">IDENTIFIED RISKS</span>
            <h2>Risk Register</h2>
          </div>

          <span className="risk-count">
            {filteredRisks.length}{" "}
            {filteredRisks.length === 1 ? "Risk" : "Risks"}
          </span>
        </div>

        <div className="risk-toolbar-row">
          <div className="risk-search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search risk title, category, owner, or impact..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>

          <select
            className="risk-inline-select"
            value={projectFilter}
            onChange={(event) => setProjectFilter(event.target.value)}
            aria-label="Filter risks by project"
          >
            {projects.map((proj) => (
              <option key={proj} value={proj}>
                {proj === "All" ? "All Projects" : proj}
              </option>
            ))}
          </select>
        </div>

        <div className="risk-severity-pills">
          {["All", "High", "Medium", "Low"].map((level) => (
            <button
              key={level}
              type="button"
              className={`risk-pill-btn ${
                severityFilter === level ? "is-active" : ""
              }`}
              onClick={() => setSeverityFilter(level)}
            >
              {level === "All" ? "All Severities" : `${level} Severity`}
            </button>
          ))}
        </div>

        <div className="risk-list">
          {filteredRisks.length > 0 ? (
            filteredRisks.map((risk, idx) => {
              const RiskIcon = risk.icon;
              const isMitigated = risk.status === "Mitigated";

              return (
                <article
                  className="risk-card risks-anim-card"
                  style={{ "--card-delay": `${220 + idx * 50}ms` }}
                  key={risk.id}
                >
                  {/* Risk Card Header */}
                  <div className="risk-card-top">
                    <div className="risk-title-area">
                      <div className="risk-card-icon">
                        <RiskIcon size={21} />
                      </div>

                      <div>
                        <h3>{risk.title}</h3>

                        <div className="risk-meta">
                          <span>{risk.category}</span>
                          <span className="meta-dot">•</span>
                          <span>{risk.project}</span>
                          <span className="meta-dot">•</span>
                          <span>{risk.scheduleImpact}</span>
                        </div>
                      </div>
                    </div>

                    <div className="risk-card-badges">
                      <span
                        className={`risk-status-pill ${
                          isMitigated ? "is-mitigated" : "is-open"
                        }`}
                      >
                        {risk.status}
                      </span>

                      <span
                        className={`severity-badge ${risk.severity.toLowerCase()}`}
                      >
                        {risk.severity}
                      </span>
                    </div>
                  </div>

                  {/* Probability + Impact */}
                  <div className="risk-indicators">
                    <div className="risk-indicator">
                      <span>Probability</span>
                      <strong className={risk.probability.toLowerCase()}>
                        {risk.probability}
                      </strong>
                    </div>

                    <div className="risk-indicator-divider"></div>

                    <div className="risk-indicator">
                      <span>Impact</span>
                      <strong className={risk.severity.toLowerCase()}>
                        {risk.severity}
                      </strong>
                    </div>

                    <div className="risk-indicator-divider"></div>

                    <div className="risk-indicator">
                      <span>Owner</span>
                      <strong>{risk.owner}</strong>
                    </div>
                  </div>

                  {/* Risk Details */}
                  <div className="risk-details">
                    <div className="risk-detail-block">
                      <span className="risk-detail-label">POTENTIAL IMPACT</span>
                      <p>{risk.impact}</p>
                    </div>

                    <div className="risk-detail-block">
                      <span className="risk-detail-label">MITIGATION</span>
                      <p>{risk.mitigation}</p>
                    </div>
                  </div>

                  {/* Card Footer Actions */}
                  <div className="risk-card-actions">
                    <button
                      type="button"
                      className="risk-mitigate-toggle"
                      onClick={() => handleToggleMitigationStatus(risk.id)}
                    >
                      <CheckCircle2 size={15} />
                      <span>
                        {isMitigated ? "Reopen Risk" : "Mark Mitigated"}
                      </span>
                    </button>

                    <button
                      type="button"
                      className="risk-details-button"
                      onClick={() => handleViewRisk(risk)}
                    >
                      <span>View Risk Details</span>
                      <ArrowUpRight size={16} />
                    </button>
                  </div>
                </article>
              );
            })
          ) : (
            <div className="risk-empty-state">
              <Search size={22} />

              <strong>No risks found</strong>

              <p>No risks match the selected search or filters.</p>

              <button type="button" onClick={clearFilters}>
                Clear Filters
              </button>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================
          INFORMATION NOTE
      ===================================================== */}
      <div
        className="risks-info-note risks-anim-card"
        style={{ "--card-delay": "280ms" }}
      >
        <ShieldCheck size={19} />

        <p>
          Risk analysis will later be generated dynamically from project
          requirements, ML estimation results, resource availability, and
          Gemini-based project analysis.
        </p>
      </div>

      {/* =====================================================
          RISK DETAILS MODAL
      ===================================================== */}
      {activeSelectedRisk && (
        <div className="risk-modal-overlay" onClick={closeRiskDetails}>
          <div
            className="risk-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="risk-modal-header">
              <div className="risk-modal-title">
                <div className="risk-modal-icon">
                  {(() => {
                    const ModalIcon = activeSelectedRisk.icon;
                    return <ModalIcon size={22} />;
                  })()}
                </div>

                <div>
                  <span>RISK DETAILS</span>
                  <h2>{activeSelectedRisk.title}</h2>
                </div>
              </div>

              <button
                type="button"
                className="risk-modal-close"
                onClick={closeRiskDetails}
                aria-label="Close risk details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="risk-modal-body">
              <div className="risk-modal-meta">
                <div>
                  <span>CATEGORY</span>
                  <strong>{activeSelectedRisk.category}</strong>
                </div>

                <div>
                  <span>PROJECT</span>
                  <strong>{activeSelectedRisk.project}</strong>
                </div>

                <div>
                  <span>SEVERITY</span>
                  <strong
                    className={`modal-severity ${activeSelectedRisk.severity.toLowerCase()}`}
                  >
                    {activeSelectedRisk.severity}
                  </strong>
                </div>

                <div>
                  <span>PROBABILITY</span>
                  <strong
                    className={`modal-severity ${activeSelectedRisk.probability.toLowerCase()}`}
                  >
                    {activeSelectedRisk.probability}
                  </strong>
                </div>

                <div>
                  <span>OWNER</span>
                  <strong>{activeSelectedRisk.owner}</strong>
                </div>

                <div>
                  <span>STATUS</span>
                  <strong>{activeSelectedRisk.status}</strong>
                </div>
              </div>

              <div className="risk-modal-section">
                <span>SCHEDULE & EFFORT IMPACT</span>
                <p>{activeSelectedRisk.scheduleImpact}</p>
              </div>

              <div className="risk-modal-section">
                <span>POTENTIAL IMPACT</span>
                <p>{activeSelectedRisk.impact}</p>
              </div>

              <div className="risk-modal-section">
                <span>RECOMMENDED MITIGATION</span>
                <p>{activeSelectedRisk.mitigation}</p>
              </div>

              <div className="risk-modal-note">
                <ShieldCheck size={18} />

                <p>
                  This risk assessment is based on the current project analysis
                  and may change as project requirements, resources, and
                  planning information are updated.
                </p>
              </div>
            </div>

            <div className="risk-modal-footer">
              <button
                type="button"
                className="risk-modal-secondary-btn"
                onClick={() => handleToggleMitigationStatus(activeSelectedRisk.id)}
              >
                {activeSelectedRisk.status === "Mitigated"
                  ? "Reopen Risk"
                  : "Mark Mitigated"}
              </button>

              <button
                type="button"
                className="risk-modal-close-btn"
                onClick={closeRiskDetails}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Risks;
import { useEffect, useMemo, useState } from "react";
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  BarChart3,
  Clock,
  FolderKanban,
  Plus,
  ShieldCheck,
  Sparkles,
} from "lucide-react";

import "./Dashboard.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const DASHBOARD_DATA = {
  totalProjects: 12,
  totalEstimates: 18,
  averageDurationMonths: 4.8,
  averageComplexity: "Medium",
  effortSeries: [
    { id: 1, label: "P1", title: "Project 1", effortPct: 45, duration: "3.8 Months", riskScore: 28 },
    { id: 2, label: "P2", title: "Project 2", effortPct: 65, duration: "5.0 Months", riskScore: 46 },
    { id: 3, label: "P3", title: "Project 3", effortPct: 52, duration: "4.4 Months", riskScore: 34 },
    { id: 4, label: "P4", title: "Project 4", effortPct: 82, duration: "6.4 Months", riskScore: 72 },
    { id: 5, label: "P5", title: "Project 5", effortPct: 60, duration: "4.9 Months", riskScore: 41 },
    { id: 6, label: "P6", title: "Project 6", effortPct: 74, duration: "5.7 Months", riskScore: 54 },
  ],
  projectTypes: [
    {
      id: "web",
      label: "Web Application",
      projectsCount: 5,
      share: 42,
      color: "#2563eb",
      softBg: "rgba(37, 99, 235, 0.12)",
    },
    {
      id: "ai",
      label: "AI / Machine Learning",
      projectsCount: 3,
      share: 25,
      color: "#7c3aed",
      softBg: "rgba(124, 58, 237, 0.12)",
    },
    {
      id: "mobile",
      label: "Mobile Application",
      projectsCount: 2,
      share: 18,
      color: "#0d9488",
      softBg: "rgba(13, 148, 136, 0.12)",
    },
    {
      id: "other",
      label: "Other",
      projectsCount: 2,
      share: 15,
      color: "#d97706",
      softBg: "rgba(217, 119, 6, 0.12)",
    },
  ],
  recentProjects: [
    {
      id: "ai-learning-platform",
      name: "AI Learning Platform",
      updatedLabel: "Updated recently",
      type: "AI / ML",
      complexity: "Medium",
      duration: "5.2 Months",
    },
    {
      id: "ecommerce-platform",
      name: "E-Commerce Platform",
      updatedLabel: "Updated recently",
      type: "Web Application",
      complexity: "High",
      duration: "6.5 Months",
    },
    {
      id: "fitness-mobile-app",
      name: "Fitness Mobile App",
      updatedLabel: "Updated recently",
      type: "Mobile Application",
      complexity: "Low",
      duration: "3.4 Months",
    },
  ],
};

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

function useCountUp(targetValue, duration = 650) {
  const [value, setValue] = useState(targetValue);

  useEffect(() => {
    const startValue = value;
    const delta = targetValue - startValue;
    if (delta === 0) return undefined;

    let rafId = null;
    const startTime = performance.now();

    const tick = (now) => {
      const progress = Math.min(1, (now - startTime) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      setValue(startValue + delta * eased);

      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId) cancelAnimationFrame(rafId);
    };
  }, [targetValue, duration]);

  return value;
}

function GoalCircle({ share, color }) {
  const [fillReady, setFillReady] = useState(false);

  useEffect(() => {
    const timer = requestAnimationFrame(() => setFillReady(true));
    return () => cancelAnimationFrame(timer);
  }, []);

  const radius = 17;
  const circumference = 2 * Math.PI * radius;
  const clampedShare = Math.max(0, Math.min(100, Number(share) || 0));
  const dashOffset = fillReady
    ? circumference - (clampedShare / 100) * circumference
    : circumference;

  return (
    <div
      className="project-goal-ring"
      style={{ "--type-color": color }}
      aria-hidden="true"
    >
      <svg viewBox="0 0 44 44" className="project-goal-svg">
        <circle cx="22" cy="22" r={radius} className="project-goal-track" />
        <circle
          cx="22"
          cy="22"
          r={radius}
          className="project-goal-progress"
          stroke={color}
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
        />
      </svg>
      <span className="project-goal-value">{clampedShare}%</span>
    </div>
  );
}

function EffortOverviewGraph({ series, graphMode }) {
  const [activeId, setActiveId] = useState(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const timer = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(timer);
  }, []);

  const maxScale = 100;
  const width = 560;
  const height = 220;
  const padLeft = 42;
  const padRight = 20;
  const padTop = 20;
  const padBottom = 34;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const computedPoints = useMemo(() => {
    return series.map((item, idx) => {
      const metricValue =
        graphMode === "risk" ? item.riskScore : item.effortPct;
      const x =
        series.length === 1
          ? padLeft + plotW / 2
          : padLeft + (idx / (series.length - 1)) * plotW;
      const y =
        padTop + plotH - (Math.min(metricValue, maxScale) / maxScale) * plotH;
      return { ...item, metricValue, x, y };
    });
  }, [series, graphMode, plotW, plotH]);

  const linePath = computedPoints
    .map(
      (pt, idx) =>
        `${idx === 0 ? "M" : "L"} ${pt.x.toFixed(1)} ${pt.y.toFixed(1)}`
    )
    .join(" ");

  const areaPath =
    computedPoints.length > 0
      ? `${linePath} L ${computedPoints[computedPoints.length - 1].x.toFixed(
          1
        )} ${(padTop + plotH).toFixed(1)} L ${computedPoints[0].x.toFixed(1)} ${(
          padTop + plotH
        ).toFixed(1)} Z`
      : "";

  const focusedPoint =
    computedPoints.find((pt) => pt.id === activeId) ||
    computedPoints[computedPoints.length - 1];

  return (
    <div className="dashboard-graph-wrap">
      <div className="chart-live-readout">
        <span>
          {focusedPoint
            ? graphMode === "risk"
              ? `${focusedPoint.title}: Risk Score ${focusedPoint.riskScore}/100`
              : `${focusedPoint.title}: Effort Index ${focusedPoint.effortPct}%`
            : "Inspect project metrics"}
        </span>
        <small>{focusedPoint ? `Est. ${focusedPoint.duration}` : ""}</small>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`dashboard-chart-svg ${ready ? "is-ready" : ""}`}
        role="img"
        aria-label="Project estimation overview graph across recent projects"
      >
        <defs>
          <linearGradient id="dashboardWaveFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--dash-accent)" stopOpacity="0.34" />
            <stop offset="100%" stopColor="var(--dash-accent)" stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {[0, 25, 50, 75, 100].map((tick) => {
          const yTick = padTop + plotH - (tick / maxScale) * plotH;
          return (
            <g key={tick}>
              <line
                x1={padLeft}
                y1={yTick}
                x2={width - padRight}
                y2={yTick}
                className="chart-grid-line"
              />
              <text
                x={padLeft - 8}
                y={yTick + 4}
                textAnchor="end"
                className="chart-axis-text"
              >
                {graphMode === "risk" ? tick : `${tick}%`}
              </text>
            </g>
          );
        })}

        {areaPath && (
          <path
            d={areaPath}
            fill="url(#dashboardWaveFill)"
            className="chart-area-shape"
          />
        )}

        {linePath && (
          <path d={linePath} fill="none" className="chart-line-stroke" />
        )}

        {computedPoints.map((pt) => {
          const isSelected = activeId === pt.id;
          return (
            <g
              key={pt.id}
              className="chart-node-group"
              onMouseEnter={() => setActiveId(pt.id)}
              onMouseLeave={() => setActiveId(null)}
              onFocus={() => setActiveId(pt.id)}
              onBlur={() => setActiveId(null)}
              tabIndex={0}
            >
              <circle
                cx={pt.x}
                cy={pt.y}
                r={isSelected ? 6.5 : 4.5}
                className="chart-node-dot"
              />
              <text
                x={pt.x}
                y={height - 10}
                textAnchor="middle"
                className="chart-axis-text"
              >
                {pt.label}
              </text>
            </g>
          );
        })}
      </svg>

      <div className="chart-bars" aria-hidden="true">
        {computedPoints.map((item, index) => (
          <div
            key={item.id}
            className={`chart-bar ${
              activeId === item.id ? "is-highlighted" : ""
            }`}
            style={{
              height: ready ? `${item.metricValue}%` : "12%",
              "--bar-delay": `${index * 65}ms`,
            }}
            onMouseEnter={() => setActiveId(item.id)}
            onMouseLeave={() => setActiveId(null)}
          >
            <span>{item.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function Dashboard() {
  const [graphMode, setGraphMode] = useState("effort");
  const [globalTheme, setGlobalTheme] = useState(() => resolveGlobalTheme());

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

  const animatedProjects = Math.round(useCountUp(DASHBOARD_DATA.totalProjects));
  const animatedEstimates = Math.round(useCountUp(DASHBOARD_DATA.totalEstimates));
  const animatedDuration = useCountUp(
    DASHBOARD_DATA.averageDurationMonths
  ).toFixed(1);

  const avgRiskScore = useMemo(() => {
    const total = DASHBOARD_DATA.effortSeries.reduce(
      (acc, row) => acc + row.riskScore,
      0
    );
    return Math.round(total / Math.max(1, DASHBOARD_DATA.effortSeries.length));
  }, []);

  return (
    <div
      className={`dashboard-page theme-${globalTheme}`}
      data-theme={globalTheme}
    >
      {/* =====================================================
          DASHBOARD HEADER
      ===================================================== */}
      <section
        className="dashboard-header dashboard-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="dashboard-label">PROJECT OVERVIEW</span>
          <h1>Welcome back.</h1>
          <p>
            Review your project estimates, planning insights, and recent
            activity from one place.
          </p>
        </div>

        <button
          type="button"
          className="dashboard-primary-btn"
          onClick={() => {
            window.location.href = "/app/estimate/new";
          }}
        >
          <Plus size={16} />
          <span>Create New Estimate</span>
        </button>
      </section>

      {/* =====================================================
          SUMMARY CARDS
      ===================================================== */}
      <section className="dashboard-stats">
        <div
          className="dashboard-stat-card dashboard-anim-card has-burgundy-hover"
          style={{ "--card-delay": "50ms", "--burgundy-line": "#7a1c34" }}
        >
          <div className="dashboard-stat-top">
            <span>Total Projects</span>
            <FolderKanban size={17} />
          </div>
          <strong>{animatedProjects}</strong>
          <small>Projects analyzed</small>
        </div>

        <div
          className="dashboard-stat-card dashboard-anim-card has-burgundy-hover"
          style={{ "--card-delay": "100ms", "--burgundy-line": "#7a1c34" }}
        >
          <div className="dashboard-stat-top">
            <span>Total Estimates</span>
            <BarChart3 size={17} />
          </div>
          <strong>{animatedEstimates}</strong>
          <small>Estimates generated</small>
        </div>

        <div
          className="dashboard-stat-card dashboard-anim-card has-burgundy-hover"
          style={{ "--card-delay": "150ms", "--burgundy-line": "#7a1c34" }}
        >
          <div className="dashboard-stat-top">
            <span>Average Duration</span>
            <Clock size={17} />
          </div>
          <strong>{animatedDuration}</strong>
          <small>Months per project</small>
        </div>

        <div
          className="dashboard-stat-card dashboard-anim-card has-burgundy-hover"
          style={{ "--card-delay": "200ms", "--burgundy-line": "#7a1c34" }}
        >
          <div className="dashboard-stat-top">
            <span>Average Complexity</span>
            <Activity size={17} />
          </div>
          <strong>{DASHBOARD_DATA.averageComplexity}</strong>
          <small>Across analyzed projects</small>
        </div>
      </section>

      {/* =====================================================
          ANALYTICS
      ===================================================== */}
      <section
        className="dashboard-analytics dashboard-anim-enter"
        style={{ "--section-delay": "140ms" }}
      >
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-label">ANALYTICS</span>
            <h2>Project estimation overview</h2>
          </div>

          <span className="dashboard-period">Last 6 projects</span>
        </div>

        <div className="dashboard-chart-grid">
          {/* ESTIMATION & RISK GRAPH */}
          <div className="dashboard-chart-card">
            <div className="chart-card-header">
              <div>
                <h3>
                  {graphMode === "risk"
                    ? "Risk Score Trend"
                    : "Project Estimation Overview"}
                </h3>
                <p>
                  {graphMode === "risk"
                    ? "Risk posture across recent projects"
                    : "Effort progression across recent projects"}
                </p>
              </div>

              <div
                className="dashboard-mode-pills"
                role="group"
                aria-label="Graph metric"
              >
                <button
                  type="button"
                  className={graphMode === "effort" ? "is-active" : ""}
                  onClick={() => setGraphMode("effort")}
                >
                  Effort
                </button>
                <button
                  type="button"
                  className={graphMode === "risk" ? "is-active" : ""}
                  onClick={() => setGraphMode("risk")}
                >
                  Risk
                </button>
              </div>
            </div>

            <EffortOverviewGraph
              series={DASHBOARD_DATA.effortSeries}
              graphMode={graphMode}
            />

            <div className="chart-summary-strip">
              <div className="chart-summary-pill">
                <ShieldCheck size={15} />
                <span>Avg. Risk Index: {avgRiskScore}/100</span>
              </div>
              <span className="chart-summary-hint">
                Hover or focus any project node for details
              </span>
            </div>
          </div>

          {/* PROJECT TYPES */}
          <div className="dashboard-chart-card project-types-card">
            <div className="chart-card-header">
              <div>
                <h3>Project Types</h3>
                <p>Projects count & share by category</p>
              </div>
            </div>

            <div className="project-type-list project-type-list--compact">
              {DASHBOARD_DATA.projectTypes.map((item, idx) => (
                <div
                  key={item.id}
                  className="project-type-item project-type-anim"
                  style={{
                    "--type-color": item.color,
                    "--type-soft-bg": item.softBg,
                    "--type-delay": `${180 + idx * 65}ms`,
                  }}
                >
                  <div className="project-type-left">
                    <span
                      className="project-type-dot"
                      style={{ backgroundColor: item.color }}
                    />
                    <div className="project-type-info">
                      <span className="project-type-title">{item.label}</span>
                      <span
                        className="project-type-count-badge"
                        style={{
                          color: item.color,
                          backgroundColor: item.softBg,
                        }}
                      >
                        {item.projectsCount} projects
                      </span>
                    </div>
                  </div>

                  <GoalCircle share={item.share} color={item.color} />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* =====================================================
          RECENT PROJECTS
      ===================================================== */}
      <section
        className="dashboard-projects dashboard-anim-enter"
        style={{ "--section-delay": "220ms" }}
      >
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-label">RECENT ACTIVITY</span>
            <h2>Recent projects</h2>
          </div>

          <a href="/app/projects">View all →</a>
        </div>

        <div className="dashboard-project-table">
          <div className="project-table-header">
            <span>Project</span>
            <span>Type</span>
            <span>Complexity</span>
            <span>Estimated Duration</span>
          </div>

          {DASHBOARD_DATA.recentProjects.map((project, idx) => {
            const badgeTone = project.complexity.toLowerCase();
            return (
              <div
                key={project.id}
                className="project-table-row project-row-anim"
                style={{ "--row-delay": `${260 + idx * 65}ms` }}
              >
                <div>
                  <strong>{project.name}</strong>
                  <small>{project.updatedLabel}</small>
                </div>

                <span>{project.type}</span>

                <span className={`complexity-badge ${badgeTone}`}>
                  {project.complexity}
                </span>

                <span>{project.duration}</span>
              </div>
            );
          })}
        </div>
      </section>

      {/* =====================================================
          QUICK ACTIONS (CONTINUE PLANNING)
      ===================================================== */}
      <section
        className="dashboard-quick-actions dashboard-anim-enter"
        style={{ "--section-delay": "300ms" }}
      >
        <div className="dashboard-section-heading">
          <div>
            <span className="dashboard-label">QUICK ACCESS</span>
            <h2>Continue planning</h2>
          </div>
        </div>

        <div className="quick-action-grid">
          <a
            href="/app/estimate/new"
            className="quick-action-card quick-action-anim"
            style={{ "--card-delay": "340ms" }}
          >
            <span className="quick-action-icon">
              <Plus size={16} />
            </span>

            <div>
              <h3>New Estimate</h3>
              <p>Analyze a new software project.</p>
            </div>

            <span className="quick-action-arrow">
              <ArrowRight size={16} />
            </span>
          </a>

          <a
            href="/app/risks"
            className="quick-action-card quick-action-anim"
            style={{ "--card-delay": "400ms" }}
          >
            <span className="quick-action-icon">
              <AlertTriangle size={16} />
            </span>

            <div>
              <h3>Project Risks</h3>
              <p>Review identified project risks.</p>
            </div>

            <span className="quick-action-arrow">
              <ArrowRight size={16} />
            </span>
          </a>

          <a
            href="/app/recommendations"
            className="quick-action-card quick-action-anim"
            style={{ "--card-delay": "460ms" }}
          >
            <span className="quick-action-icon">
              <Sparkles size={16} />
            </span>

            <div>
              <h3>Recommendations</h3>
              <p>Explore planning recommendations.</p>
            </div>

            <span className="quick-action-arrow">
              <ArrowRight size={16} />
            </span>
          </a>
        </div>
      </section>
    </div>
  );
}

export default Dashboard;
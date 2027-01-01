import { adminFetch } from "../../services/adminSession";
import { useEffect, useMemo, useState } from "react";

import {
  Users,
  UserCog,
  FolderKanban,
  Calculator,
  UserCheck,
  AlertTriangle,
  Activity,
  ArrowUpRight,
  Clock3,
  Sparkles,
  Target,
  BarChart3,
  Server,
  Layers,
  CheckCircle2,
} from "lucide-react";

import "./AdminDashboard.css";

const API_BASE_URL = import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const PORTFOLIO_COLORS = [
  "#711d3c",
  "#4f46e5",
  "#0d9488",
  "#d97706",
  "#0284c7",
  "#db2777",
];

function AdminDashboard() {
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const fetchDashboard = async () => {
      try {
        setLoading(true);
        setError("");

        const token = localStorage.getItem("planwise_access_token");

        if (!token) {
          setError("Authentication required. Please log in again.");
          setLoading(false);
          return;
        }

        const response = await adminFetch(
          `${API_BASE_URL}/api/admin/dashboard`,
          {
            method: "GET",
            signal: controller.signal,
            headers: {
              Authorization: `Bearer ${token}`,
              Accept: "application/json",
            },
          }
        );

        if (controller.signal.aborted) return;

        if (response.status === 403) {
          throw new Error(
            "You do not have permission to access the admin dashboard."
          );
        }

        if (!response.ok) {
          throw new Error("Failed to load dashboard data.");
        }

        const data = await response.json();
        if (!controller.signal.aborted) setDashboardData(data);
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(
          err.message || "Something went wrong while loading the dashboard."
        );
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    };

    fetchDashboard();
    return () => controller.abort();
  }, []);

  const stats = dashboardData?.stats;
  const projectTypeDistribution = useMemo(
    () => dashboardData?.project_type_distribution || [],
    [dashboardData?.project_type_distribution]
  );
  const recentProjects = dashboardData?.recent_projects || [];
  const employeeResourceSummary = dashboardData?.employee_resource_summary;
  const recentActivity = dashboardData?.recent_activity || [];

  const systemStatus = useMemo(() => {
    const raw = Array.isArray(dashboardData?.system_status) ? dashboardData.system_status.filter(Boolean) : [];
    const filtered = raw.filter(
      (item) => !String(item?.name || "").toLowerCase().includes("gemini")
    );

    return filtered;
  }, [dashboardData]);

  const isHealthy = systemStatus.length > 0 && systemStatus.every(
    (item) => ["operational", "healthy", "online", "ok"].includes(
      String(item.status).toLowerCase()
    )
  );

  const formatProjectDate = (dateString) => {
    if (!dateString) return "Date unavailable";
    const date = new Date(dateString);
    if (Number.isNaN(date.getTime())) return "Date unavailable";
    return date.toLocaleDateString("en-US", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const formatProjectStatus = (status) => {
    if (!status) return "Unknown";
    return String(status).replace(/[_-]+/g, " ");
  };

  const getProjectProgressPct = (status) => {
    const key = String(status || "").toLowerCase();
    if (key === "completed") return 100;
    if (key === "in_progress" || key === "in-progress" || key === "active") {
      return 68;
    }
    if (key === "planning") return 38;
    return 22;
  };

  const totalProjects = Number(stats?.projects) || 0;
  const draftProjects = Number(stats?.draft_projects) || 0;
  const activeProjects = Math.max(totalProjects - draftProjects, 0);
  const estimatesCount = Number(
    stats?.estimates ?? stats?.total_estimates ?? 0
  );
  const highRiskCount = Number(
    stats?.high_risk_projects ?? stats?.high_risk ?? 0
  );

  const resourceMetrics = useMemo(() => {
    const total = Number(employeeResourceSummary?.total) || 0;
    const available = Number(employeeResourceSummary?.available) || 0;
    const partial = Number(employeeResourceSummary?.partially_available) || 0;
    const unavailable = Number(employeeResourceSummary?.unavailable) || 0;
    const capacityHours =
      Number(employeeResourceSummary?.total_capacity_hours) || 0;

    const pct = (val) => (total > 0 ? Math.round((val / total) * 100) : 0);

    return {
      total,
      available,
      partial,
      unavailable,
      capacityHours,
      availablePct: pct(available),
      partialPct: pct(partial),
      unavailablePct: pct(unavailable),
    };
  }, [employeeResourceSummary]);

  const donutSegments = useMemo(() => {
    const sumCount = projectTypeDistribution.reduce(
      (sum, item) => sum + (Number(item.count) || 0),
      0
    );
    if (sumCount <= 0) return [];

    const radius = 38;
    const circumference = 2 * Math.PI * radius;
    let offset = 0;

    return projectTypeDistribution.map((item, idx) => {
      const count = Number(item.count) || 0;
      const ratio = count / sumCount;
      const dash = ratio * circumference;
      const segment = {
        label: item.project_type,
        count,
        pct: Math.round(ratio * 100),
        color: PORTFOLIO_COLORS[idx % PORTFOLIO_COLORS.length],
        dasharray: `${dash} ${circumference}`,
        dashoffset: -offset,
      };
      offset += dash;
      return segment;
    });
  }, [projectTypeDistribution]);

  const telemetryBars = useMemo(() => {
    const items = [
      { label: "Users", value: Number(stats?.users) || 0, color: "#4f46e5" },
      {
        label: "Employees",
        value: Number(stats?.employees) || 0,
        color: "#0d9488",
      },
      { label: "Projects", value: totalProjects, color: "#711d3c" },
      {
        label: "Available",
        value: resourceMetrics.available,
        color: "#0284c7",
      },
      { label: "Estimates", value: estimatesCount, color: "#d97706" },
    ];
    const maxVal = Math.max(...items.map((i) => i.value), 1);
    return items.map((item) => ({
      ...item,
      heightPct: Math.max(
        Math.round((item.value / maxVal) * 100),
        item.value > 0 ? 2 : 0
      ),
    }));
  }, [stats, totalProjects, resourceMetrics.available, estimatesCount]);

  const goalRing = useMemo(() => {
    const radius = 34;
    const circumference = 2 * Math.PI * radius;
    const progress =
      totalProjects > 0
        ? Math.round((activeProjects / totalProjects) * 100)
        : resourceMetrics.availablePct;
    const dashOffset = circumference - (progress / 100) * circumference;

    return {
      progress,
      circumference,
      dashOffset,
    };
  }, [totalProjects, activeProjects, resourceMetrics.availablePct]);

  return (
    <div className="admin-dashboard">
      {/* PAGE HEADER */}
      <div className="admin-dashboard-header admin-anim-fade-up">
        <div>
          <span className="admin-dashboard-eyebrow">
            <Sparkles size={13} />
            ADMIN OVERVIEW
          </span>
          <h1>Admin Dashboard</h1>
          <p>
            Review users, team capacity, projects, estimates, and system health.
          </p>
        </div>

        <a
          className="admin-dashboard-action"
          href="/admin/activity"
          style={{ textDecoration: "none" }}
        >
          <Activity size={16} />
          View Activity
        </a>
      </div>

      {error ? (
        <div className="admin-dashboard-error" role="alert">{error}</div>
      ) : (
        <>
          {/* OVERVIEW CARDS */}
          <div className="admin-stat-grid">
            <div
              className="admin-stat-card admin-anim-card accent-indigo"
              style={{ "--delay": "0ms" }}
            >
              <div className="admin-stat-card-top">
                <div className="admin-stat-icon">
                  <Users size={19} />
                </div>
                <span className="admin-stat-label">USERS</span>
              </div>
              <div className="admin-stat-value">
                {loading ? "—" : stats?.users ?? 0}
              </div>
              <div className="admin-stat-footer">
                <span>registered accounts</span>
              </div>
            </div>

            <div
              className="admin-stat-card admin-anim-card accent-teal"
              style={{ "--delay": "60ms" }}
            >
              <div className="admin-stat-card-top">
                <div className="admin-stat-icon">
                  <UserCog size={19} />
                </div>
                <span className="admin-stat-label">EMPLOYEES</span>
              </div>
              <div className="admin-stat-value">
                {loading ? "—" : stats?.employees ?? 0}
              </div>
              <div className="admin-stat-footer">
                <span>active staff profiles</span>
              </div>
            </div>

            <div
              className="admin-stat-card admin-anim-card accent-burgundy"
              style={{ "--delay": "120ms" }}
            >
              <div className="admin-stat-card-top">
                <div className="admin-stat-icon">
                  <FolderKanban size={19} />
                </div>
                <span className="admin-stat-label">PROJECTS</span>
              </div>
              <div className="admin-stat-value">
                {loading ? "—" : totalProjects}
              </div>
              <div className="admin-stat-footer">
                <span>{loading ? "—" : activeProjects} active</span>
                <span>•</span>
                <span>{loading ? "—" : draftProjects} draft</span>
              </div>
            </div>

            <div
              className="admin-stat-card admin-anim-card accent-amber"
              style={{ "--delay": "180ms" }}
            >
              <div className="admin-stat-card-top">
                <div className="admin-stat-icon">
                  <Calculator size={19} />
                </div>
                <span className="admin-stat-label">ESTIMATES</span>
              </div>
              <div className="admin-stat-value">
                {loading ? "—" : estimatesCount}
              </div>
              <div className="admin-stat-footer">
                <span>total estimates</span>
              </div>
            </div>

            <div
              className="admin-stat-card admin-anim-card accent-sky"
              style={{ "--delay": "240ms" }}
            >
              <div className="admin-stat-card-top">
                <div className="admin-stat-icon">
                  <UserCheck size={19} />
                </div>
                <span className="admin-stat-label">RESOURCES</span>
              </div>
              <div className="admin-stat-value">
                {loading ? "—" : resourceMetrics.total}
              </div>
              <div className="admin-stat-footer">
                <span>{loading ? "—" : resourceMetrics.available} available</span>
              </div>
            </div>

            <div
              className="admin-stat-card admin-anim-card accent-rose"
              style={{ "--delay": "300ms" }}
            >
              <div className="admin-stat-card-top">
                <div className="admin-stat-icon admin-stat-icon-danger">
                  <AlertTriangle size={19} />
                </div>
                <span className="admin-stat-label">HIGH RISK</span>
              </div>
              <div className="admin-stat-value">
                {loading ? "—" : highRiskCount}
              </div>
              <div className="admin-stat-footer">
                <span>{loading ? "—" : highRiskCount === 0 ? "all clear" : "needs review"}</span>
              </div>
            </div>
          </div>

          {/* ANALYTICS & GOAL STRIP */}
          <div className="admin-analytics-strip admin-anim-fade-up">
            <section className="admin-dashboard-panel admin-telemetry-panel">
              <div className="admin-panel-header">
                <div>
                  <span className="admin-panel-eyebrow">
                    <BarChart3 size={13} />
                    SYSTEM TELEMETRY
                  </span>
                  <h2>Platform Distribution</h2>
                </div>
                <span className="admin-pill-badge">Overview</span>
              </div>

              <div
                className="admin-column-chart"
                role="img"
                aria-label="Platform metrics bar chart"
              >
                {telemetryBars.map((bar) => (
                  <div className="admin-column-item" key={bar.label}>
                    <strong className="admin-column-val">
                      {loading ? "—" : bar.value}
                    </strong>
                    <div className="admin-column-track">
                      <span
                        className="admin-column-fill"
                        style={{
                          "--bar-width": `${loading ? 0 : bar.heightPct}%`,
                          height: "var(--bar-width)",
                          background: `linear-gradient(180deg, ${bar.color}, ${bar.color}bb)`,
                        }}
                      />
                    </div>
                    <span className="admin-column-label">{bar.label}</span>
                  </div>
                ))}
              </div>
            </section>

            <section className="admin-dashboard-panel admin-goal-panel">
              <div className="admin-panel-header">
                <div>
                  <span className="admin-panel-eyebrow">
                    <Target size={13} />
                    DELIVERY GOAL
                  </span>
                  <h2>Execution Readiness</h2>
                </div>
              </div>

              <div className="admin-goal-body">
                <div className="admin-goal-ring-wrap">
                  <svg viewBox="0 0 90 90" className="admin-goal-ring">
                    <circle
                      cx="45"
                      cy="45"
                      r="34"
                      fill="none"
                      strokeWidth="9"
                      className="admin-goal-track"
                    />
                    <circle
                      cx="45"
                      cy="45"
                      r="34"
                      fill="none"
                      strokeWidth="9"
                      strokeLinecap="round"
                      stroke="url(#goalGradient)"
                      strokeDasharray={goalRing.circumference}
                      strokeDashoffset={
                        loading ? goalRing.circumference : goalRing.dashOffset
                      }
                      transform="rotate(-90 45 45)"
                      className="admin-goal-progress"
                    />
                    <defs>
                      <linearGradient
                        id="goalGradient"
                        x1="0%"
                        y1="0%"
                        x2="100%"
                        y2="100%"
                      >
                        <stop offset="0%" stopColor="#711d3c" />
                        <stop offset="55%" stopColor="#4f46e5" />
                        <stop offset="100%" stopColor="#0d9488" />
                      </linearGradient>
                    </defs>
                  </svg>
                  <div className="admin-goal-center">
                    <strong>{loading ? "—" : `${goalRing.progress}%`}</strong>
                    <span>Ready</span>
                  </div>
                </div>

                <div className="admin-goal-metrics">
                  <div className="admin-goal-row">
                    <span className="dot-teal" />
                    <span>Team Availability</span>
                    <strong>
                      {loading ? "—" : `${resourceMetrics.availablePct}%`}
                    </strong>
                  </div>
                  <div className="admin-goal-row">
                    <span className="dot-indigo" />
                    <span>Weekly Capacity</span>
                    <strong>
                      {loading ? "—" : `${resourceMetrics.capacityHours} hrs`}
                    </strong>
                  </div>
                  <div className="admin-goal-row">
                    <span className="dot-burgundy" />
                    <span>Active Projects</span>
                    <strong>
                      {loading ? "—" : `${activeProjects} / ${totalProjects}`}
                    </strong>
                  </div>
                </div>
              </div>
            </section>
          </div>

          {/* MAIN DASHBOARD GRID */}
          <div className="admin-dashboard-grid">
            <div className="admin-dashboard-stack">
              {/* PROJECT OVERVIEW */}
              <section className="admin-dashboard-panel admin-project-overview admin-anim-fade-up">
                <div className="admin-panel-header">
                  <div>
                    <span className="admin-panel-eyebrow">
                      <Layers size={13} />
                      PROJECT PORTFOLIO
                    </span>
                    <h2>Project Overview</h2>
                  </div>
                  <a
                    className="admin-panel-link"
                    href="/admin/projects"
                    style={{ textDecoration: "none" }}
                  >
                    View Projects
                    <ArrowUpRight size={14} />
                  </a>
                </div>

                {!loading && donutSegments.length > 0 && (
                  <div className="admin-donut-wrap">
                    <svg
                      className="admin-donut-chart"
                      viewBox="0 0 100 100"
                      aria-label="Project type distribution chart"
                    >
                      <circle
                        className="admin-donut-track"
                        cx="50"
                        cy="50"
                        r="38"
                        fill="none"
                        strokeWidth="12"
                      />
                      {donutSegments.map((seg) => (
                        <circle
                          key={seg.label}
                          className="admin-donut-segment"
                          cx="50"
                          cy="50"
                          r="38"
                          fill="none"
                          stroke={seg.color}
                          strokeWidth="12"
                          strokeDasharray={seg.dasharray}
                          strokeDashoffset={seg.dashoffset}
                          transform="rotate(-90 50 50)"
                        />
                      ))}
                    </svg>
                    <div className="admin-donut-center">
                      <strong>{totalProjects}</strong>
                      <span>Projects</span>
                    </div>
                  </div>
                )}

                <div className="admin-project-bars">
                  {loading ? (
                    <div className="admin-project-empty">
                      <Clock3 size={18} />
                      <span>Loading project data...</span>
                    </div>
                  ) : projectTypeDistribution.length === 0 ? (
                    <div className="admin-project-empty">
                      <FolderKanban size={18} />
                      <span>No project data available.</span>
                    </div>
                  ) : (
                    projectTypeDistribution.map((item, idx) => {
                      const percentage =
                        totalProjects > 0
                          ? Math.round((item.count / totalProjects) * 100)
                          : 0;
                      const color = PORTFOLIO_COLORS[idx % PORTFOLIO_COLORS.length];

                      return (
                        <div className="admin-project-bar-row" key={item.project_type}>
                          <div className="admin-project-bar-label">
                            <span className="admin-bar-label-with-dot">
                              <i
                                className="admin-legend-dot"
                                style={{ background: color }}
                              />
                              {item.project_type}
                            </span>
                            <strong>
                              {item.count} ({percentage}%)
                            </strong>
                          </div>

                          <div className="admin-project-bar">
                            <span
                              className="admin-bar-fill"
                              style={{
                                width: `${percentage}%`,
                                background: color,
                              }}
                            />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                <div className="admin-project-overview-footer">
                  <div>
                    <span>Total portfolio</span>
                    <strong>{totalProjects}</strong>
                  </div>
                  <div>
                    <span>Project categories</span>
                    <strong>{projectTypeDistribution.length}</strong>
                  </div>
                </div>
              </section>

              {/* EMPLOYEE & RESOURCE SUMMARY */}
              <section className="admin-dashboard-panel admin-resource-panel admin-anim-fade-up">
                <div className="admin-panel-header">
                  <div>
                    <span className="admin-panel-eyebrow">
                      <UserCheck size={13} />
                      TEAM CAPACITY
                    </span>
                    <h2>Employee & Resource Summary</h2>
                  </div>
                  <a
                    className="admin-panel-link"
                    href="/admin/employees"
                    style={{ textDecoration: "none" }}
                  >
                    Manage
                    <ArrowUpRight size={14} />
                  </a>
                </div>

                <div className="admin-resource-hero-kpi">
                  <div>
                    <strong>{loading ? "—" : resourceMetrics.total}</strong>
                    <span>Total Staff</span>
                  </div>
                  <div className="admin-resource-capacity-pill">
                    <span>Weekly Capacity</span>
                    <strong>
                      {loading ? "—" : `${resourceMetrics.capacityHours} hrs`}
                    </strong>
                  </div>
                </div>

                <div className="admin-resource-kpi-grid">
                  <div className="admin-resource-kpi is-available">
                    <span>Available</span>
                    <strong>{loading ? "—" : resourceMetrics.available}</strong>
                  </div>
                  <div className="admin-resource-kpi is-partial">
                    <span>Partial</span>
                    <strong>{loading ? "—" : resourceMetrics.partial}</strong>
                  </div>
                  <div className="admin-resource-kpi is-unavailable">
                    <span>Unavailable</span>
                    <strong>{loading ? "—" : resourceMetrics.unavailable}</strong>
                  </div>
                </div>

                <div className="admin-resource-visual">
                  <div className="admin-resource-visual-header">
                    <span>Availability mix</span>
                    <strong>
                      {loading ? "—" : `${resourceMetrics.availablePct}%`}
                    </strong>
                  </div>

                  <div
                    className="admin-stacked-bar"
                    aria-label="Resource availability bar"
                  >
                    <span
                      className="seg-available"
                      style={{ width: `${resourceMetrics.availablePct}%` }}
                    />
                    <span
                      className="seg-partial"
                      style={{ width: `${resourceMetrics.partialPct}%` }}
                    />
                    <span
                      className="seg-unavailable"
                      style={{ width: `${resourceMetrics.unavailablePct}%` }}
                    />
                  </div>

                  <div className="admin-resource-visual-footer">
                    <span>Available {resourceMetrics.availablePct}%</span>
                    <span>Partial {resourceMetrics.partialPct}%</span>
                    <span>Unavailable {resourceMetrics.unavailablePct}%</span>
                  </div>
                </div>
              </section>
            </div>

            <div className="admin-dashboard-stack">
              {/* RECENT PROJECTS */}
              <section className="admin-dashboard-panel admin-recent-projects admin-anim-fade-up">
                <div className="admin-panel-header">
                  <div>
                    <span className="admin-panel-eyebrow">
                      <FolderKanban size={13} />
                      PROJECT ACTIVITY
                    </span>
                    <h2>Recent Projects</h2>
                  </div>
                  <a
                    className="admin-panel-link"
                    href="/admin/projects"
                    style={{ textDecoration: "none" }}
                  >
                    View All
                    <ArrowUpRight size={14} />
                  </a>
                </div>

                <div className="admin-recent-project-list" tabIndex={0} role="region" aria-label="Recent projects">
                  {loading ? (
                    <div className="admin-project-empty">
                      <Clock3 size={18} />
                      <span>Loading recent projects...</span>
                    </div>
                  ) : recentProjects.length === 0 ? (
                    <div className="admin-project-empty">
                      <FolderKanban size={18} />
                      <span>No projects found.</span>
                    </div>
                  ) : (
                    recentProjects.map((project) => {
                      const progressPct = getProjectProgressPct(project.status);

                      return (
                        <div
                          className={`admin-recent-project-card status-${project.status}`}
                          key={project.id}
                        >
                          <div className="admin-recent-project-row-top">
                            <div className="admin-recent-project-main">
                              <div className="admin-recent-project-icon">
                                <FolderKanban size={16} />
                              </div>
                              <div className="admin-recent-project-info">
                                <strong title={project.name}>{project.name}</strong>
                                <span>{project.project_type}</span>
                              </div>
                            </div>

                            <div className="admin-recent-project-meta">
                              <span
                                className={`admin-project-status admin-project-status-${project.status}`}
                              >
                                {formatProjectStatus(project.status)}
                              </span>
                              <div className="admin-recent-project-owner">
                                <span>{project.owner_name}</span>
                                <small>{formatProjectDate(project.created_at)}</small>
                              </div>
                            </div>
                          </div>

                          <div className="admin-recent-project-foot">
                            <span>Estimated stage progress</span>
                            <strong>{progressPct}%</strong>
                          </div>
                          <div className="admin-recent-project-track" aria-hidden="true">
                            <span style={{ width: `${progressPct}%` }} />
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </section>
            </div>

            {/* RECENT ACTIVITY */}
            <section className="admin-dashboard-panel admin-recent-activity admin-anim-fade-up">
              <div className="admin-panel-header">
                <div>
                  <span className="admin-panel-eyebrow">
                    <Activity size={13} />
                    SYSTEM ACTIVITY
                  </span>
                  <h2>Recent Activity</h2>
                </div>
                <a
                  className="admin-panel-link"
                  href="/admin/activity"
                  style={{ textDecoration: "none" }}
                >
                  View All
                  <ArrowUpRight size={14} />
                </a>
              </div>

              <div className="admin-activity-feed">
                {loading ? (
                  <div className="admin-project-empty">
                    <Clock3 size={18} />
                    <span>Loading recent activity...</span>
                  </div>
                ) : recentActivity.length === 0 ? (
                  <div className="admin-project-empty">
                    <Activity size={18} />
                    <span>No recent activity.</span>
                  </div>
                ) : (
                  recentActivity.map((activity) => (
                    <div className="admin-activity-card" key={activity.id}>
                      <div className="admin-activity-rail">
                        <span className="admin-activity-dot" />
                      </div>
                      <div className="admin-activity-content">
                        <div className="admin-activity-top">
                          <strong>{formatProjectStatus(activity.action)}</strong>
                          <time>{formatProjectDate(activity.created_at)}</time>
                        </div>
                        <span>{activity.description}</span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </section>

            {/* SYSTEM STATUS */}
            <section className="admin-dashboard-panel admin-system-status-panel admin-anim-fade-up">
              <div className="admin-panel-header">
                <div>
                  <span className="admin-panel-eyebrow">
                    <Server size={13} />
                    SYSTEM HEALTH
                  </span>
                  <h2>System Status</h2>
                </div>
                {isHealthy && (
                  <span className="admin-health-pill">
                    <CheckCircle2 size={13} />
                    Healthy
                  </span>
                )}
              </div>

              <div className="admin-system-status-grid">
                {loading ? (
                  <div className="admin-project-empty">
                    <Clock3 size={18} />
                    <span>Checking system status...</span>
                  </div>
                ) : systemStatus.length === 0 ? (
                  <div className="admin-project-empty">System status unavailable.</div>
                ) : (
                  systemStatus.map((item) => (
                    <div className="admin-status-card" key={item.name}>
                      <div className="admin-status-card-head">
                        <span className="admin-status-pulse" />
                        <strong>{item.name}</strong>
                        <span
                          className={`admin-status-badge admin-status-${item.status}`}
                        >
                          {formatProjectStatus(item.status)}
                        </span>
                      </div>
                      <p className="admin-status-desc">{item.message}</p>
                    </div>
                  ))
                )}
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
}

export default AdminDashboard;
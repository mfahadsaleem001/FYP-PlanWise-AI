import { scheduleAdminLoad } from "../../services/scheduleAdminLoad";
import { adminFetch } from "../../services/adminSession";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Activity,
  Calculator,
  Clock3,
  Download,
  FileText,
  FolderPlus,
  Info,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  UserCheck,
  UserMinus,
  UserPlus,
  X,
} from "lucide-react";

import "./AdminActivity.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const ACTIVITY_ENDPOINT = "/api/admin/activity-logs";
const EXPORT_ENDPOINT = "/api/admin/activity-logs/export";
const ACTIVITIES_PER_PAGE = 10;
const VISIBLE_PAGE_BUTTONS = 3;

const getAuthHeaders = () => {
  const token =
    localStorage.getItem("planwise_access_token") ||
    localStorage.getItem("access_token") ||
    localStorage.getItem("token") ||
    localStorage.getItem("authToken") ||
    sessionStorage.getItem("access_token") ||
    "";
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const parseActivityDate = (rawDate) => {
  if (!rawDate) return null;
  if (rawDate instanceof Date) {
    return Number.isNaN(rawDate.getTime()) ? null : rawDate;
  }
  let normalized = String(rawDate).trim();
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(normalized)) {
    normalized = normalized.replace(" ", "T") + "Z";
  }
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatRelativeTime = (rawDate, fallback = "Just now") => {
  const parsed = parseActivityDate(rawDate);
  if (!parsed) return fallback;

  const diffSeconds = Math.max(
    0,
    Math.floor((Date.now() - parsed.getTime()) / 1000)
  );
  if (diffSeconds < 60) return "Just now";
  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes} minute${diffMinutes === 1 ? "" : "s"} ago`;
  }
  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
  }
  const diffDays = Math.floor(diffHours / 24);
  return `${diffDays} day${diffDays === 1 ? "" : "s"} ago`;
};

const formatDisplayDate = (rawDate, fallback = "N/A") => {
  const parsed = parseActivityDate(rawDate);
  if (!parsed) return fallback;
  return parsed.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
};

const normalizeActivityItem = (item, index = 0) => {
  const rawDate = item?.date || item?.created_at || "";
  const category = String(item?.category || "system").toLowerCase();
  const type = String(item?.type || item?.event_type || category).toLowerCase();

  return {
    id: item?.id ?? `activity-${index}`,
    type,
    title: item?.title || "System activity",
    description: item?.description || "",
    user: item?.user || item?.actor_name || "System",
    time: item?.time || formatRelativeTime(rawDate),
    date: formatDisplayDate(rawDate, item?.date || "N/A"),
    rawDate,
    category,
  };
};

const getActivityIcon = (type) => {
  switch (type) {
    case "user_registered":
      return <UserPlus size={17} />;
    case "login":
      return <LogIn size={17} />;
    case "project_created":
      return <FolderPlus size={17} />;
    case "estimate_generated":
      return <Calculator size={17} />;
    case "employee_assigned":
      return <UserCheck size={17} />;
    case "employee_released":
      return <UserMinus size={17} />;
    case "risk_detected":
      return <ShieldAlert size={17} />;
    case "report_generated":
      return <FileText size={17} />;
    default:
      return <Activity size={17} />;
  }
};

const getActivityClass = (type) => {
  switch (type) {
    case "user_registered":
      return "user";
    case "login":
      return "login";
    case "project_created":
      return "project";
    case "estimate_generated":
      return "estimate";
    case "employee_assigned":
      return "resource";
    case "employee_released":
      return "release";
    case "risk_detected":
      return "risk";
    case "report_generated":
      return "report";
    default:
      return "default";
  }
};

const parseErrorMessage = async (response) => {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
      return data.detail[0].msg;
    }
    if (typeof data?.message === "string") return data.message;
  } catch {
    // Ignore non-JSON error bodies
  }
  return `Request failed (HTTP ${response.status}).`;
};

function AdminActivity() {
  const [activities, setActivities] = useState([]);
  const [totalServerCount, setTotalServerCount] = useState(0);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [activityFilter, setActivityFilter] = useState("all");
  const [timeFilter, setTimeFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [isExporting, setIsExporting] = useState(false);
  const [statusNotice, setStatusNotice] = useState(null);

  const abortControllerRef = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const buildQueryParams = useCallback(
    (pageToFetch = currentPage, includePagination = true) => {
      const params = new URLSearchParams({
        category: activityFilter,
        time_filter: timeFilter,
      });

      if (includePagination) {
        const offset = (pageToFetch - 1) * ACTIVITIES_PER_PAGE;
        params.set("limit", String(ACTIVITIES_PER_PAGE));
        params.set("offset", String(offset));
      }

      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      return params;
    },
    [activityFilter, currentPage, debouncedSearch, timeFilter]
  );

  const fetchActivities = useCallback(
    async (showBanner = false, pageOverride = currentPage) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      try {
        const params = buildQueryParams(pageOverride, true);
        const response = await adminFetch(
          `${API_BASE_URL}${ACTIVITY_ENDPOINT}?${params.toString()}`,
          {
            headers: { ...getAuthHeaders() },
            signal: controller.signal,
          }
        );

        if (response.status === 403) {
          const detail = await parseErrorMessage(response);
          setActivities([]);
          setTotalServerCount(0);
          setStatusNotice({
            type: "error",
            text: detail || "Admin authorization required to view activity logs.",
          });
          return;
        }

        if (!response.ok) {
          const detail = await parseErrorMessage(response);
          throw new Error(detail);
        }

        const payload = await response.json();
        const rows = Array.isArray(payload?.items)
          ? payload.items
          : Array.isArray(payload)
          ? payload
          : [];
        const serverTotal =
          typeof payload?.total === "number" ? payload.total : rows.length;

        setActivities(rows.map((item, idx) => normalizeActivityItem(item, idx)));
        setTotalServerCount(serverTotal);

        if (showBanner) {
          setStatusNotice({
            type: "success",
            text: `Synced ${rows.length} of ${serverTotal} live activity logs from PostgreSQL.`,
          });
        } else {
          setStatusNotice((prev) => (prev?.type === "error" ? null : prev));
        }
      } catch (error) {
        if (error?.name === "AbortError") return;
        setStatusNotice({
          type: "error",
          text:
            error?.message ||
            "Unable to fetch live activity logs from the backend.",
        });
      } finally {
        if (abortControllerRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [buildQueryParams, currentPage]
  );

  useEffect(() => {
    const cancelLoad = scheduleAdminLoad(() => fetchActivities(false, currentPage));
    return () => {
      cancelLoad();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [currentPage, fetchActivities]);

  const handleExportCsv = async () => {
    setIsExporting(true);
    try {
      const params = buildQueryParams(currentPage, false);
      const response = await adminFetch(
        `${API_BASE_URL}${EXPORT_ENDPOINT}?${params.toString()}`,
        { headers: { ...getAuthHeaders() } }
      );

      if (!response.ok) {
        const detail = await parseErrorMessage(response);
        throw new Error(detail);
      }

      const blob = await response.blob();
      const disposition = response.headers.get("content-disposition") || "";
      const filenameMatch = disposition.match(/filename="?([^";]+)"?/i);
      const filename =
        filenameMatch?.[1] ||
        `activity-logs-${new Date().toISOString().slice(0, 10)}.csv`;

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.URL.revokeObjectURL(url);

      setStatusNotice({
        type: "success",
        text: `Downloaded ${filename} with current filter criteria.`,
      });
    } catch (error) {
      setStatusNotice({
        type: "error",
        text: error?.message || "Failed to export CSV from backend.",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const summaryCounts = useMemo(() => {
    const now = new Date();
    const startOfToday = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate()
    );

    let todayCount = 0;
    let userCount = 0;
    let systemCount = 0;

    for (const item of activities) {
      const cat = String(item.category || "").toLowerCase();
      if (cat === "user") userCount += 1;
      if (cat === "system") systemCount += 1;

      const parsedDate = parseActivityDate(item.rawDate || item.date);
      if (parsedDate && parsedDate >= startOfToday) {
        todayCount += 1;
      }
    }

    return {
      total: totalServerCount,
      today: todayCount,
      user: userCount,
      system: systemCount,
    };
  }, [activities, totalServerCount]);

  const totalPages = Math.max(
    1,
    Math.ceil(totalServerCount / ACTIVITIES_PER_PAGE)
  );
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * ACTIVITIES_PER_PAGE;
  const endIndex = Math.min(startIndex + activities.length, totalServerCount);

  const pageNumbers = useMemo(() => {
    const windowSize = Math.min(VISIBLE_PAGE_BUTTONS, totalPages);
    let start = Math.max(1, safeCurrentPage - Math.floor(windowSize / 2));
    const end = Math.min(totalPages, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);

    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [safeCurrentPage, totalPages]);

  const handleResetFilters = () => {
    setSearchTerm("");
    setDebouncedSearch("");
    setActivityFilter("all");
    setTimeFilter("all");
    setCurrentPage(1);
    setStatusNotice(null);
  };

  const goToPage = (targetPage) => {
    const clamped = Math.max(1, Math.min(totalPages, targetPage));
    setCurrentPage(clamped);
  };

  return (
    <section className="admin-activity">
      <div className="admin-page-header">
        <div className="admin-page-header-content">
          <span className="admin-page-eyebrow">SYSTEM</span>
          <h1>Activity Logs</h1>
          <p>
            Monitor important user, project, resource, estimation, and system
            activities across PlanWise.
          </p>
        </div>

        <div className="admin-activity-actions">
          <button
            type="button"
            className="admin-activity-refresh-btn"
            onClick={() => fetchActivities(true, safeCurrentPage)}
            disabled={isLoading}
          >
            <RefreshCw
              size={15}
              className={isLoading ? "admin-activity-spin" : undefined}
            />
            {isLoading ? "Syncing..." : "Refresh"}
          </button>

          <button
            type="button"
            className="admin-activity-refresh-btn"
            onClick={handleExportCsv}
            disabled={isExporting}
          >
            <Download size={15} />
            {isExporting ? "Exporting..." : "Export CSV"}
          </button>
        </div>
      </div>

      {statusNotice && (
        <div
          className={`admin-activity-notice ${
            statusNotice.type === "error" ? "is-error" : "is-success"
          }`}
          role={statusNotice.type === "error" ? "alert" : "status"}
        >
          <div>
            <Info size={15} />
            <span>{statusNotice.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice(null)}
            aria-label="Dismiss notice"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <section className="admin-dashboard pw-admin-summary" aria-label="Summary">
        <div className="admin-stat-grid">
          <div className="admin-stat-card admin-anim-card accent-indigo" style={{ "--delay": "0ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><Activity size={19} /></div>
              <span className="admin-stat-label">TOTAL ACTIVITIES</span>
            </div>
            <div className="admin-stat-value">{isLoading && !activities.length ? "—" : summaryCounts.total.toLocaleString()}</div>
            <div className="admin-stat-footer">all matching events</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-amber" style={{ "--delay": "45ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><Clock3 size={19} /></div>
              <span className="admin-stat-label">TODAY</span>
            </div>
            <div className="admin-stat-value">{isLoading && !activities.length ? "—" : summaryCounts.today.toLocaleString()}</div>
            <div className="admin-stat-footer">today on this page</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-teal" style={{ "--delay": "90ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><UserPlus size={19} /></div>
              <span className="admin-stat-label">USER</span>
            </div>
            <div className="admin-stat-value">{isLoading && !activities.length ? "—" : summaryCounts.user.toLocaleString()}</div>
            <div className="admin-stat-footer">user events on this page</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-burgundy" style={{ "--delay": "135ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><ShieldAlert size={19} /></div>
              <span className="admin-stat-label">SYSTEM</span>
            </div>
            <div className="admin-stat-value">{isLoading && !activities.length ? "—" : summaryCounts.system.toLocaleString()}</div>
            <div className="admin-stat-footer">system events on this page</div>
          </div>
        </div>
      </section>

      <div className="admin-activity-panel">
        <div className="admin-activity-toolbar">
          <div className="admin-activity-search">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search activities..."
              value={searchTerm}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                setCurrentPage(1);
              }}
              aria-label="Search activities"
            />
          </div>

          <div className="admin-activity-filters">
            <select
              value={activityFilter}
              onChange={(event) => {
                setActivityFilter(event.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter activities by type"
            >
              <option value="all">All Activity</option>
              <option value="user">User Activity</option>
              <option value="project">Project Activity</option>
              <option value="resource">Resource Activity</option>
              <option value="system">System Activity</option>
            </select>

            <select
              value={timeFilter}
              onChange={(event) => {
                setTimeFilter(event.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter activities by time"
            >
              <option value="all">All Time</option>
              <option value="today">Today</option>
              <option value="week">This Week</option>
              <option value="month">This Month</option>
            </select>
          </div>
        </div>

        <div className="admin-activity-list" aria-live="polite">
          {isLoading && activities.length === 0 ? (
            <div className="admin-activity-empty">
              <p>Loading live activities...</p>
            </div>
          ) : activities.length > 0 ? (
            activities.map((activity) => (
              <div className="admin-activity-item" key={activity.id}>
                <div
                  className={`admin-activity-icon ${getActivityClass(
                    activity.type
                  )}`}
                >
                  {getActivityIcon(activity.type)}
                </div>

                <div className="admin-activity-content">
                  <div className="admin-activity-main">
                    <strong>{activity.title}</strong>
                    <span>{activity.description}</span>
                  </div>

                  <div className="admin-activity-meta">
                    <span>By {activity.user}</span>
                    <span className="admin-activity-dot">•</span>
                    <span>{activity.date}</span>
                  </div>
                </div>

                <div className="admin-activity-time">
                  <Clock3 size={14} />
                  <span>{activity.time}</span>
                </div>
              </div>
            ))
          ) : (
            <div className="admin-activity-empty">
              <p>No live activities found.</p>
              {(searchTerm ||
                activityFilter !== "all" ||
                timeFilter !== "all") && (
                <button
                  type="button"
                  className="admin-activity-reset-btn"
                  onClick={handleResetFilters}
                >
                  Reset filters
                </button>
              )}
            </div>
          )}
        </div>

        <div className="admin-activity-footer">
          <span>
            {totalServerCount === 0
              ? "Showing 0 of 0 activities"
              : `Showing ${startIndex + 1}-${endIndex} of ${totalServerCount} activities`}
          </span>

          <div className="admin-activity-pagination">
            <button
              type="button"
              disabled={safeCurrentPage <= 1 || isLoading}
              onClick={() => goToPage(safeCurrentPage - 1)}
            >
              Previous
            </button>

            {pageNumbers.map((page) => (
              <button
                type="button"
                key={page}
                disabled={isLoading}
                className={safeCurrentPage === page ? "active" : ""}
                onClick={() => goToPage(page)}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages || isLoading}
              onClick={() => goToPage(safeCurrentPage + 1)}
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default AdminActivity;
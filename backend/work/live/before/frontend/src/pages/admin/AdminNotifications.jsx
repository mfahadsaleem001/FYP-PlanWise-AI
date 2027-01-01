import { scheduleAdminLoad } from "../../services/scheduleAdminLoad";
import { adminFetch } from "../../services/adminSession";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AlertTriangle,
  Bell,
  BrainCircuit,
  Calculator,
  Check,
  CheckCheck,
  FileWarning,
  Flag,
  FolderPlus,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  Target,
  UserPlus,
  Users,
  Wallet,
  X,
} from "lucide-react";

import "./AdminNotifications.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const NOTIFICATIONS_ENDPOINT = "/api/admin/notifications";
const NOTIFICATIONS_PER_PAGE = 10;
const VISIBLE_PAGE_BUTTONS = 3;

const NOTIFICATION_ICONS = {
  resource: Users,
  conflict: Users,
  risk: AlertTriangle,
  user: UserPlus,
  project: FolderPlus,
  model: BrainCircuit,
  analysis: BrainCircuit,
  report: FileWarning,
  system: CheckCircleFallback,
  estimate: Calculator,
  milestone: Flag,
  cost: Wallet,
  security: ShieldCheck,
  target: Target,
};

function CheckCircleFallback(props) {
  return <ShieldCheck {...props} />;
}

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

const parseRelativeTime = (rawDate, fallback = "Just now") => {
  if (!rawDate) return fallback;
  let normalized = rawDate;
  if (typeof normalized === "string") {
    const trimmed = normalized.trim();
    if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?$/.test(trimmed)) {
      normalized = trimmed.replace(" ", "T") + "Z";
    }
  }
  const parsed = new Date(normalized);
  if (Number.isNaN(parsed.getTime())) return fallback;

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
  if (diffDays === 1) return "Yesterday";
  return `${diffDays} days ago`;
};

const normalizeNotification = (item, index = 0) => {
  const rawDate = item?.created_at || item?.date || "";
  const type = String(item?.type || "system").toLowerCase();
  const isRead =
    item?.status === "read" ||
    item?.is_read === true ||
    Boolean(item?.read_at);

  return {
    id: item?.id ?? `notification-${index}`,
    type,
    title: item?.title || "System notification",
    description: item?.description || item?.message || "",
    time: item?.time || parseRelativeTime(rawDate),
    status: isRead ? "read" : "unread",
  };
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
    // Ignore non-JSON error responses
  }
  return `Request failed (HTTP ${response.status}).`;
};

function AdminNotifications() {
  const [notifications, setNotifications] = useState([]);
  const [serverSummary, setServerSummary] = useState(null);
  const [totalServerCount, setTotalServerCount] = useState(0);

  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [notificationFilter, setNotificationFilter] = useState("all");
  const [currentPage, setCurrentPage] = useState(1);

  const [isLoading, setIsLoading] = useState(true);
  const [isUpdatingAll, setIsUpdatingAll] = useState(false);
  const [updatingIds, setUpdatingIds] = useState({});
  const [statusNotice, setStatusNotice] = useState(null);

  const abortControllerRef = useRef(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchTerm.trim());
    }, 180);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  const fetchNotifications = useCallback(
    async (pageOverride = currentPage) => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      const controller = new AbortController();
      abortControllerRef.current = controller;

      setIsLoading(true);
      try {
        const params = new URLSearchParams({
          filter: notificationFilter,
          limit: String(NOTIFICATIONS_PER_PAGE),
          offset: String((pageOverride - 1) * NOTIFICATIONS_PER_PAGE),
        });
        if (debouncedSearch) {
          params.set("search", debouncedSearch);
        }

        const response = await adminFetch(
          `${API_BASE_URL}${NOTIFICATIONS_ENDPOINT}?${params.toString()}`,
          {
            headers: { ...getAuthHeaders() },
            signal: controller.signal,
          }
        );

        if (response.status === 403) {
          const detail = await parseErrorMessage(response);
          setNotifications([]);
          setTotalServerCount(0);
          setServerSummary(null);
          setStatusNotice({
            type: "error",
            text: detail || "Admin authorization required to view notifications.",
          });
          return;
        }

        if (!response.ok) {
          throw new Error(await parseErrorMessage(response));
        }

        const payload = await response.json();
        const rows = Array.isArray(payload?.items)
          ? payload.items
          : Array.isArray(payload)
          ? payload
          : [];
        const total =
          typeof payload?.total === "number" ? payload.total : rows.length;

        setNotifications(rows.map((item, idx) => normalizeNotification(item, idx)));
        setTotalServerCount(total);
        setServerSummary(
          payload?.summary && typeof payload.summary === "object"
            ? payload.summary
            : null
        );

        setStatusNotice((prev) => (prev?.type === "error" ? null : prev));
      } catch (error) {
        if (error?.name === "AbortError") return;
        setStatusNotice({
          type: "error",
          text: error?.message || "Could not load live notifications.",
        });
      } finally {
        if (abortControllerRef.current === controller) {
          setIsLoading(false);
        }
      }
    },
    [currentPage, debouncedSearch, notificationFilter]
  );

  useEffect(() => {
    const cancelLoad = scheduleAdminLoad(() => fetchNotifications(currentPage));
    return () => {
      cancelLoad();
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
  }, [currentPage, fetchNotifications]);

  const summary = useMemo(() => {
    if (serverSummary) {
      return {
        total: Number(serverSummary.total ?? totalServerCount) || 0,
        unread: Number(serverSummary.unread ?? 0) || 0,
        resource: Number(serverSummary.resource ?? 0) || 0,
        risk: Number(serverSummary.risk ?? 0) || 0,
      };
    }

    return {
      total: totalServerCount,
      unread: notifications.filter((n) => n.status === "unread").length,
      resource: notifications.filter((n) => n.type === "resource").length,
      risk: notifications.filter((n) => n.type === "risk").length,
    };
  }, [notifications, serverSummary, totalServerCount]);

  const totalPages = Math.max(
    1,
    Math.ceil(totalServerCount / NOTIFICATIONS_PER_PAGE)
  );
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * NOTIFICATIONS_PER_PAGE;
  const endIndex = Math.min(startIndex + notifications.length, totalServerCount);

  const pageNumbers = useMemo(() => {
    const windowSize = Math.min(VISIBLE_PAGE_BUTTONS, totalPages);
    let start = Math.max(1, safeCurrentPage - Math.floor(windowSize / 2));
    const end = Math.min(totalPages, start + windowSize - 1);
    start = Math.max(1, end - windowSize + 1);
    return Array.from({ length: end - start + 1 }, (_, index) => start + index);
  }, [safeCurrentPage, totalPages]);

  const handleMarkAsRead = async (notificationId) => {
    setUpdatingIds((prev) => ({ ...prev, [notificationId]: true }));
    try {
      const response = await adminFetch(
        `${API_BASE_URL}${NOTIFICATIONS_ENDPOINT}/${notificationId}/read`,
        {
          method: "PATCH",
          headers: { ...getAuthHeaders() },
        }
      );

      if (!response.ok) {
        throw new Error(await parseErrorMessage(response));
      }

      setNotifications((prev) =>
        prev.map((item) =>
          item.id === notificationId ? { ...item, status: "read" } : item
        )
      );
      setServerSummary((prev) =>
        prev
          ? { ...prev, unread: Math.max(0, Number(prev.unread || 0) - 1) }
          : prev
      );
      setStatusNotice({
        type: "success",
        text: "Notification marked as read.",
      });
    } catch (error) {
      setStatusNotice({
        type: "error",
        text: error?.message || "Failed to mark notification as read.",
      });
    } finally {
      setUpdatingIds((prev) => {
        const next = { ...prev };
        delete next[notificationId];
        return next;
      });
    }
  };

  const handleMarkAllAsRead = async () => {
    setIsUpdatingAll(true);
    try {
      const response = await adminFetch(
        `${API_BASE_URL}${NOTIFICATIONS_ENDPOINT}/read-all`,
        {
          method: "PATCH",
          headers: { ...getAuthHeaders() },
        }
      );

      if (!response.ok) {
        throw new Error(await parseErrorMessage(response));
      }

      setNotifications((prev) =>
        prev.map((item) => ({ ...item, status: "read" }))
      );
      setServerSummary((prev) => (prev ? { ...prev, unread: 0 } : prev));
      setStatusNotice({
        type: "success",
        text: "All notifications marked as read.",
      });
    } catch (error) {
      setStatusNotice({
        type: "error",
        text: error?.message || "Failed to mark all notifications as read.",
      });
    } finally {
      setIsUpdatingAll(false);
    }
  };

  const renderIcon = (type) => {
    const IconComponent = NOTIFICATION_ICONS[type] || Bell;
    return <IconComponent size={17} />;
  };

  return (
    <section className="admin-notifications">
      <div className="admin-page-header">
        <div className="admin-page-header-content">
          <span className="admin-page-eyebrow">SYSTEM</span>
          <h1>Notifications</h1>
          <p>
            Review project risks, estimation updates, resource issues, AI
            analysis events, and important PlanWise system notifications.
          </p>
        </div>

        <div className="admin-notifications-actions">
          <button
            type="button"
            className="admin-notifications-refresh"
            onClick={() => fetchNotifications(safeCurrentPage)}
            disabled={isLoading}
          >
            <RefreshCw
              size={15}
              className={isLoading ? "admin-spin" : undefined}
            />
            <span>{isLoading ? "Syncing..." : "Refresh"}</span>
          </button>

          <button
            type="button"
            className="admin-mark-all"
            onClick={handleMarkAllAsRead}
            disabled={summary.unread === 0 || isUpdatingAll}
            title={
              summary.unread === 0
                ? "All notifications are already read"
                : "Mark all notifications as read"
            }
          >
            <CheckCheck size={16} />
            <span>{isUpdatingAll ? "Updating..." : "Mark All Read"}</span>
          </button>
        </div>
      </div>

      {statusNotice && (
        <div
          className={`admin-notifications-notice ${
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
              <div className="admin-stat-icon"><Bell size={19} /></div>
              <span className="admin-stat-label">TOTAL NOTIFICATIONS</span>
            </div>
            <div className="admin-stat-value">{isLoading && !notifications.length ? "—" : summary.total.toLocaleString()}</div>
            <div className="admin-stat-footer">all notifications</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-amber" style={{ "--delay": "45ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><AlertTriangle size={19} /></div>
              <span className="admin-stat-label">UNREAD</span>
            </div>
            <div className="admin-stat-value">{isLoading && !notifications.length ? "—" : summary.unread.toLocaleString()}</div>
            <div className="admin-stat-footer">not yet read</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-teal" style={{ "--delay": "90ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><Users size={19} /></div>
              <span className="admin-stat-label">RESOURCE ALERTS</span>
            </div>
            <div className="admin-stat-value">{isLoading && !notifications.length ? "—" : summary.resource.toLocaleString()}</div>
            <div className="admin-stat-footer">team and availability</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-rose" style={{ "--delay": "135ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><AlertTriangle size={19} /></div>
              <span className="admin-stat-label">RISK ALERTS</span>
            </div>
            <div className="admin-stat-value">{isLoading && !notifications.length ? "—" : summary.risk.toLocaleString()}</div>
            <div className="admin-stat-footer">project risk updates</div>
          </div>
        </div>
      </section>

      <div className="admin-notifications-panel">
        <div className="admin-notifications-toolbar">
          <div className="admin-notification-search">
            <Search size={16} />
            <input
              type="search"
              placeholder="Search notifications..."
              value={searchTerm}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              onChange={(event) => {
                setSearchTerm(event.target.value);
                setCurrentPage(1);
              }}
              aria-label="Search notifications"
            />
          </div>

          <div className="admin-notification-filters">
            <select
              value={notificationFilter}
              onChange={(event) => {
                setNotificationFilter(event.target.value);
                setCurrentPage(1);
              }}
              aria-label="Filter notifications"
            >
              <option value="all">All Notifications</option>
              <option value="unread">Unread</option>
              <option value="resource">Resource Alerts</option>
              <option value="risk">Risk Alerts</option>
              <option value="system">System Events</option>
            </select>
          </div>
        </div>

        <div className="admin-notification-list" aria-live="polite">
          {isLoading && notifications.length === 0 ? (
            <div className="admin-notification-empty">
              Loading notifications...
            </div>
          ) : notifications.length > 0 ? (
            notifications.map((notification) => {
              const isUnread = notification.status === "unread";
              const isBusy = Boolean(updatingIds[notification.id]);

              return (
                <div
                  className={`admin-notification-item ${
                    isUnread ? "unread" : ""
                  }`}
                  key={notification.id}
                >
                  <div
                    className={`admin-notification-icon ${notification.type}`}
                  >
                    {renderIcon(notification.type)}
                  </div>

                  <div className="admin-notification-content">
                    <div className="admin-notification-title-row">
                      <strong>{notification.title}</strong>
                      {isUnread && <span className="admin-unread-dot" />}
                    </div>

                    <p>{notification.description}</p>

                    <span className="admin-notification-time">
                      {notification.time}
                    </span>
                  </div>

                  <button
                    type="button"
                    className="admin-notification-read"
                    title={isUnread ? "Mark as read" : "Already read"}
                    aria-label={
                      isUnread
                        ? `Mark ${notification.title} as read`
                        : `${notification.title} is already read`
                    }
                    disabled={!isUnread || isBusy}
                    onClick={() => handleMarkAsRead(notification.id)}
                  >
                    <Check size={15} />
                  </button>
                </div>
              );
            })
          ) : (
            <div className="admin-notification-empty">
              No notifications found.
            </div>
          )}
        </div>

        <div className="admin-notifications-footer">
          <span>
            {totalServerCount === 0
              ? "Showing 0 of 0 notifications"
              : `Showing ${startIndex + 1}-${endIndex} of ${totalServerCount} notifications`}
          </span>

          <div className="admin-notifications-pagination">
            <button
              type="button"
              disabled={safeCurrentPage <= 1 || isLoading}
              onClick={() =>
                setCurrentPage((page) => Math.max(1, page - 1))
              }
            >
              Previous
            </button>

            {pageNumbers.map((page) => (
              <button
                type="button"
                key={page}
                disabled={isLoading}
                className={safeCurrentPage === page ? "active" : ""}
                onClick={() => setCurrentPage(page)}
              >
                {page}
              </button>
            ))}

            <button
              type="button"
              disabled={safeCurrentPage >= totalPages || isLoading}
              onClick={() =>
                setCurrentPage((page) => Math.min(totalPages, page + 1))
              }
            >
              Next
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}

export default AdminNotifications;
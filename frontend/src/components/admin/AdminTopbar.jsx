import { adminFetch } from "../../services/adminSession";
import {
  Bell,
  Search,
  ShieldCheck,
  CheckCheck,
  RefreshCw,
  X,
} from "lucide-react";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import "./AdminTopbar.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const NOTIFICATIONS_ENDPOINTS = [
  "/api/admin/notifications",
  "/api/admin/activity?limit=10",
];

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

const formatRelativeTime = (value) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return String(value);

  const diffSec = Math.max(0, Math.floor((Date.now() - date.getTime()) / 1000));
  if (diffSec < 60) return "Just now";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
};

const normalizeNotificationItem = (raw, index) => {
  const title =
    raw?.title ||
    raw?.message ||
    raw?.action ||
    raw?.event ||
    "Workspace update";
  const description =
    raw?.description ||
    raw?.detail ||
    raw?.details ||
    raw?.target ||
    "";
  const timestamp =
    raw?.created_at ||
    raw?.timestamp ||
    raw?.time ||
    raw?.updated_at ||
    "";

  const rawPath = raw?.path || raw?.url || raw?.target_path || "";
  const path =
    typeof rawPath === "string" && rawPath.startsWith("/admin")
      ? rawPath
      : "/admin/activity";

  return {
    id: String(raw?.id ?? raw?._id ?? `notif-${index}`),
    title: String(title),
    description: description ? String(description) : "",
    time: formatRelativeTime(timestamp),
    path,
    read: Boolean(raw?.read ?? raw?.is_read ?? false),
  };
};

function AdminTopbar() {
  const [searchQuery, setSearchQuery] = useState("");
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [isLoadingNotifs, setIsLoadingNotifs] = useState(false);
  const [activeEndpoint, setActiveEndpoint] = useState(null);

  const notificationsRef = useRef(null);
  const abortRef = useRef(null);

  const searchItems = useMemo(
    () => [
      // PAGES
      {
        title: "Users",
        path: "/admin/users",
        keywords: "users user accounts registered customers",
      },
      {
        title: "Projects",
        path: "/admin/projects",
        keywords: "projects project management",
      },
      {
        title: "Employees & Resources",
        path: "/admin/employees",
        keywords:
          "employees employee resources developers availability workload",
      },
      {
        title: "Project Requests",
        path: "/admin/project-requests",
        keywords: "requests project request development pending review",
      },
      {
        title: "Activity Logs",
        path: "/admin/activity",
        keywords: "activity logs audit history actions",
      },
      {
        title: "Settings",
        path: "/admin/settings",
        keywords: "settings configuration theme preferences",
      },

      // USERS
      { title: "Ali Raza", path: "/admin/users", keywords: "ali raza user active" },
      { title: "Sara Khan", path: "/admin/users", keywords: "sara khan user active" },
      {
        title: "Ahmed Hassan",
        path: "/admin/users",
        keywords: "ahmed hassan user inactive",
      },
      {
        title: "Ayesha Malik",
        path: "/admin/users",
        keywords: "ayesha malik user active",
      },
      {
        title: "Hamza Shah",
        path: "/admin/users",
        keywords: "hamza shah user active",
      },
      {
        title: "Mariam Iqbal",
        path: "/admin/users",
        keywords: "mariam iqbal user inactive",
      },

      // PROJECTS
      {
        title: "E-Commerce Platform",
        path: "/admin/projects",
        keywords:
          "e commerce ecommerce platform web application development",
      },
      {
        title: "AI Recommendation Engine",
        path: "/admin/projects",
        keywords: "ai recommendation machine learning ml planning",
      },
      {
        title: "Customer Mobile App",
        path: "/admin/projects",
        keywords: "customer mobile app application development",
      },
      {
        title: "Business Analytics Portal",
        path: "/admin/projects",
        keywords: "business analytics portal web completed",
      },
      {
        title: "Healthcare Management System",
        path: "/admin/projects",
        keywords: "healthcare management desktop software development",
      },
      {
        title: "SaaS Project Management Tool",
        path: "/admin/projects",
        keywords: "saas project management tool on hold",
      },

      // EMPLOYEES
      {
        title: "Hamza Khan",
        path: "/admin/employees",
        keywords: "hamza khan backend developer assigned django python",
      },
      {
        title: "Ahmed Ali",
        path: "/admin/employees",
        keywords: "ahmed ali frontend developer available react javascript",
      },
      {
        title: "Sara Ahmed",
        path: "/admin/employees",
        keywords: "sara ahmed qa engineer testing postman selenium",
      },
      {
        title: "Usman Tariq",
        path: "/admin/employees",
        keywords: "usman tariq ml engineer machine learning pytorch",
      },
      {
        title: "Bilal Hassan",
        path: "/admin/employees",
        keywords:
          "bilal hassan frontend developer unavailable react typescript",
      },
    ],
    []
  );

  const fetchNotifications = useCallback(async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoadingNotifs(true);
    try {
      for (const endpoint of NOTIFICATIONS_ENDPOINTS) {
        const response = await adminFetch(`${API_BASE_URL}${endpoint}`, {
          headers: { ...getAuthHeaders() },
          signal: controller.signal,
        });

        if (!response.ok) continue;

        const payload = await response.json();
        const rawList = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.notifications)
          ? payload.notifications
          : Array.isArray(payload?.items)
          ? payload.items
          : Array.isArray(payload?.logs)
          ? payload.logs
          : Array.isArray(payload?.data)
          ? payload.data
          : [];

        setActiveEndpoint(endpoint);
        setNotifications(rawList.map(normalizeNotificationItem));
        return;
      }

      setNotifications([]);
    } catch (error) {
      if (error?.name === "AbortError") return;
      setNotifications([]);
    } finally {
      if (abortRef.current === controller) {
        setIsLoadingNotifs(false);
      }
    }
  }, []);

  useEffect(() => {
    fetchNotifications();
    const intervalId = window.setInterval(fetchNotifications, 60000);
    return () => {
      window.clearInterval(intervalId);
      abortRef.current?.abort();
    };
  }, [fetchNotifications]);

  const navigateTo = (path) => {
    if (path && path !== window.location.pathname) {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
    }
  };

  const handleSearchKeyDown = (event) => {
    if (event.key === "Escape") {
      setSearchQuery("");
      return;
    }

    if (event.key !== "Enter") return;

    const normalized = searchQuery.trim().toLowerCase();
    window.dispatchEvent(
      new CustomEvent("admin-topbar-search", { detail: normalized })
    );

    if (!normalized) return;

    const match = searchItems.find((item) =>
      `${item.title} ${item.keywords}`.toLowerCase().includes(normalized)
    );

    if (match) {
      navigateTo(match.path);
    }
  };

  useEffect(() => {
    const handleOutsideClick = (event) => {
      if (
        notificationsRef.current &&
        !notificationsRef.current.contains(event.target)
      ) {
        setNotificationsOpen(false);
      }
    };

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setNotificationsOpen(false);
      }
    };

    document.addEventListener("mousedown", handleOutsideClick);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handleOutsideClick);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, []);

  const unreadCount = notifications.filter((item) => !item.read).length;

  const handleToggleNotifications = () => {
    const nextOpen = !notificationsOpen;
    setNotificationsOpen(nextOpen);
    if (nextOpen) {
      fetchNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) => prev.map((item) => ({ ...item, read: true })));

    if (activeEndpoint === "/api/admin/notifications") {
      try {
        await adminFetch(`${API_BASE_URL}/api/admin/notifications/read-all`, {
          method: "PATCH",
          headers: { ...getAuthHeaders() },
        });
      } catch {
        // Keep optimistic UI state
      }
    }
  };

  const handleNotificationClick = async (item) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === item.id ? { ...n, read: true } : n))
    );
    setNotificationsOpen(false);

    if (activeEndpoint === "/api/admin/notifications") {
      try {
        await adminFetch(
          `${API_BASE_URL}/api/admin/notifications/${encodeURIComponent(
            item.id
          )}/read`,
          {
            method: "PATCH",
            headers: { ...getAuthHeaders() },
          }
        );
      } catch {
        // Keep optimistic UI state
      }
    }

    navigateTo(item.path);
  };

  return (
    <header className="admin-topbar">
      <div className="admin-topbar-left">
        <div className="admin-topbar-heading">
          <span>PLANWISE AI</span>
          <h2>Administration Workspace</h2>
        </div>
      </div>

      <div className="admin-topbar-right">
        <div className="admin-search-wrapper">
          <div className="admin-search">
            <Search size={16} />
            <input
              type="text"
              name="admin-workspace-search-nofill"
              id="admin-workspace-search-nofill"
              placeholder="Search..."
              aria-label="Search workspace"
              autoComplete="new-password"
              autoCorrect="off"
              autoCapitalize="off"
              spellCheck={false}
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              onKeyDown={handleSearchKeyDown}
            />
          </div>
        </div>

        <div className="admin-notifications-wrap" ref={notificationsRef}>
          <button
            type="button"
            className="admin-topbar-icon-btn"
            title="Notifications"
            aria-label="Notifications"
            aria-expanded={notificationsOpen}
            onClick={handleToggleNotifications}
          >
            <Bell size={18} />
            {unreadCount > 0 && (
              <span className="admin-notification-dot" aria-hidden="true" />
            )}
          </button>

          {notificationsOpen && (
            <div
              className="admin-notifications-popover"
              role="dialog"
              aria-label="Notifications"
            >
              <div className="admin-notifications-header">
                <div>
                  <strong>Notifications</strong>
                  <span>
                    {isLoadingNotifs
                      ? "Syncing..."
                      : `${unreadCount} unread`}
                  </span>
                </div>

                <div className="admin-notifications-actions">
                  <button
                    type="button"
                    className="admin-close-popover-btn"
                    title="Refresh notifications"
                    aria-label="Refresh notifications"
                    onClick={fetchNotifications}
                    disabled={isLoadingNotifs}
                  >
                    <RefreshCw
                      size={13}
                      className={isLoadingNotifs ? "admin-spin" : ""}
                    />
                  </button>
                  {unreadCount > 0 && (
                    <button
                      type="button"
                      className="admin-mark-read-btn"
                      onClick={handleMarkAllRead}
                    >
                      <CheckCheck size={13} />
                      <span>Mark read</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="admin-close-popover-btn"
                    aria-label="Close notifications"
                    onClick={() => setNotificationsOpen(false)}
                  >
                    <X size={14} />
                  </button>
                </div>
              </div>

              <div className="admin-notifications-list">
                {notifications.length === 0 ? (
                  <p className="admin-notifications-empty">
                    {isLoadingNotifs
                      ? "Loading live notifications..."
                      : "No notifications yet."}
                  </p>
                ) : (
                  notifications.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className={`admin-notification-item ${
                        item.read ? "is-read" : "is-unread"
                      }`}
                      onClick={() => handleNotificationClick(item)}
                    >
                      <span className="admin-notification-bullet" />
                      <span className="admin-notification-body">
                        <strong>{item.title}</strong>
                        {item.description && <small>{item.description}</small>}
                      </span>
                      {item.time && <time>{item.time}</time>}
                    </button>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

        <div className="admin-topbar-user">
          <div className="admin-topbar-avatar">
            <ShieldCheck size={17} />
          </div>

          <div className="admin-topbar-user-info">
            <strong>Administrator</strong>
            <span>System Admin</span>
          </div>
        </div>
      </div>
    </header>
  );
}

export default AdminTopbar;
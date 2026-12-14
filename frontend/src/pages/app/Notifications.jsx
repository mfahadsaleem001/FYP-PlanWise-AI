import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  Bell,
  CheckCheck,
  CheckCircle2,
  CircleAlert,
  FileText,
  Users,
  X,
} from "lucide-react";

import "./Notifications.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const INITIAL_NOTIFICATIONS = [
  {
    id: 1,
    type: "success",
    title: "Project analysis completed",
    message:
      "The estimation and planning analysis for AI Learning Platform has been completed successfully.",
    time: "10 minutes ago",
    read: false,
    icon: CheckCircle2,
  },
  {
    id: 2,
    type: "warning",
    title: "Resource gap detected",
    message:
      "The current project plan requires 2 additional resources to meet the recommended team requirements.",
    time: "1 hour ago",
    read: false,
    icon: Users,
  },
  {
    id: 3,
    type: "risk",
    title: "High project risk identified",
    message:
      "Insufficient Development Capacity has been identified as a high-severity project risk.",
    time: "3 hours ago",
    read: false,
    icon: AlertTriangle,
  },
  {
    id: 4,
    type: "report",
    title: "Project report generated",
    message:
      "The complete project estimation and planning report for AI Learning Platform is ready.",
    time: "Yesterday",
    read: true,
    icon: FileText,
  },
  {
    id: 5,
    type: "analysis",
    title: "Estimation updated",
    message:
      "The project estimation has been updated with the latest analysis results.",
    time: "Yesterday",
    read: true,
    icon: BarChart3,
  },
  {
    id: 6,
    type: "risk",
    title: "Requirement change risk",
    message:
      "Potential requirement changes may affect the estimated project timeline.",
    time: "2 days ago",
    read: true,
    icon: CircleAlert,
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

function Notifications() {
  const [globalTheme, setGlobalTheme] = useState(() => resolveGlobalTheme());
  const [notifications, setNotifications] = useState(INITIAL_NOTIFICATIONS);
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedNotification, setSelectedNotification] = useState(null);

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
    if (!selectedNotification) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setSelectedNotification(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedNotification]);

  const unreadCount = useMemo(
    () => notifications.filter((notification) => !notification.read).length,
    [notifications]
  );

  const readCount = notifications.length - unreadCount;

  const visibleNotifications = useMemo(() => {
    if (statusFilter === "unread") {
      return notifications.filter((item) => !item.read);
    }
    if (statusFilter === "read") {
      return notifications.filter((item) => item.read);
    }
    return notifications;
  }, [notifications, statusFilter]);

  const handleMarkAllAsRead = () => {
    setNotifications((currentNotifications) =>
      currentNotifications.map((notification) => ({
        ...notification,
        read: true,
      }))
    );
  };

  const handleViewNotification = (notification) => {
    setNotifications((currentNotifications) =>
      currentNotifications.map((item) =>
        item.id === notification.id ? { ...item, read: true } : item
      )
    );

    setSelectedNotification({
      ...notification,
      read: true,
    });
  };

  const closeNotificationModal = () => {
    setSelectedNotification(null);
  };

  const getNotificationTypeLabel = (type) => {
    const labels = {
      success: "Project Update",
      warning: "Resource Alert",
      risk: "Risk Alert",
      report: "Report Update",
      analysis: "Analysis Update",
    };

    return labels[type] || "Notification";
  };

  return (
    <div
      className={`notifications-page theme-${globalTheme}`}
      data-theme={globalTheme}
    >
      {/* =====================================================
          PAGE HEADER
          ===================================================== */}
      <header
        className="notifications-header notif-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="page-eyebrow">ACCOUNT ACTIVITY</span>

          <h1>Notifications</h1>

          <p>
            Stay updated with project analysis, risks, resources, estimates, and
            generated reports.
          </p>
        </div>

        <button
          type="button"
          className="mark-all-btn"
          onClick={handleMarkAllAsRead}
          disabled={unreadCount === 0}
        >
          <CheckCheck size={17} />
          <span>
            {unreadCount === 0 ? "All notifications read" : "Mark all as read"}
          </span>
        </button>
      </header>

      {/* =====================================================
          NOTIFICATION SUMMARY
          ===================================================== */}
      <section className="notifications-summary">
        <div
          className="notification-summary-card notif-anim-card"
          style={{ "--card-delay": "60ms" }}
        >
          <div className="notification-summary-icon">
            <Bell size={20} />
          </div>

          <div>
            <span>Total Notifications</span>
            <strong>{notifications.length}</strong>
          </div>
        </div>

        <div
          className="notification-summary-card notif-anim-card"
          style={{ "--card-delay": "110ms" }}
        >
          <div className="notification-summary-icon unread-icon">
            <CircleAlert size={20} />
          </div>

          <div>
            <span>Unread</span>
            <strong>{unreadCount}</strong>
          </div>
        </div>

        <div
          className="notification-summary-card notif-anim-card"
          style={{ "--card-delay": "160ms" }}
        >
          <div className="notification-summary-icon">
            <CheckCheck size={20} />
          </div>

          <div>
            <span>Read</span>
            <strong>{readCount}</strong>
          </div>
        </div>
      </section>

      {/* =====================================================
          NOTIFICATION LIST
          ===================================================== */}
      <section
        className="notifications-section notif-anim-enter"
        style={{ "--section-delay": "180ms" }}
      >
        <div className="section-heading">
          <div className="notif-heading-row">
            <div>
              <span className="section-eyebrow">RECENT ACTIVITY</span>

              <h2>Recent Notifications</h2>

              <p>
                Important updates related to your projects and planning activity.
              </p>
            </div>

            <div
              className="notif-filter-group"
              role="group"
              aria-label="Filter notifications by read status"
            >
              <button
                type="button"
                className={`notif-filter-btn ${
                  statusFilter === "all" ? "is-active" : ""
                }`}
                onClick={() => setStatusFilter("all")}
              >
                All ({notifications.length})
              </button>

              <button
                type="button"
                className={`notif-filter-btn ${
                  statusFilter === "unread" ? "is-active" : ""
                }`}
                onClick={() => setStatusFilter("unread")}
              >
                Unread ({unreadCount})
              </button>

              <button
                type="button"
                className={`notif-filter-btn ${
                  statusFilter === "read" ? "is-active" : ""
                }`}
                onClick={() => setStatusFilter("read")}
              >
                Read ({readCount})
              </button>
            </div>
          </div>
        </div>

        <div className="notification-list">
          {visibleNotifications.length > 0 ? (
            visibleNotifications.map((notification, idx) => {
              const Icon = notification.icon;

              return (
                <article
                  className={`notification-card notif-anim-card ${
                    notification.read ? "read" : "unread"
                  }`}
                  style={{ "--card-delay": `${190 + idx * 40}ms` }}
                  key={notification.id}
                >
                  <div className={`notification-icon ${notification.type}`}>
                    <Icon size={19} />
                  </div>

                  <div className="notification-content">
                    <div className="notification-title-row">
                      <h3>{notification.title}</h3>

                      <span className="notification-type-tag">
                        {getNotificationTypeLabel(notification.type)}
                      </span>

                      {!notification.read && (
                        <span className="unread-dot" aria-label="Unread" />
                      )}
                    </div>

                    <p>{notification.message}</p>

                    <span className="notification-time">{notification.time}</span>
                  </div>

                  <button
                    type="button"
                    className="notification-view-btn"
                    onClick={() => handleViewNotification(notification)}
                  >
                    View
                  </button>
                </article>
              );
            })
          ) : (
            <div className="notif-empty-state">
              <span>No {statusFilter} notifications right now.</span>
              <button
                type="button"
                className="notif-filter-btn is-active"
                onClick={() => setStatusFilter("all")}
              >
                Show All ({notifications.length})
              </button>
            </div>
          )}
        </div>
      </section>

      {/* =====================================================
          INFORMATION
          ===================================================== */}
      <section
        className="notifications-info notif-anim-card"
        style={{ "--card-delay": "250ms" }}
      >
        <div className="notifications-info-icon">
          <Bell size={20} />
        </div>

        <div>
          <strong>Intelligent Project Alerts</strong>

          <p>
            Notifications will later be generated dynamically when project
            analysis, estimation, risk detection, resource planning, or report
            generation events occur.
          </p>
        </div>
      </section>

      {/* =====================================================
          NOTIFICATION DETAILS MODAL
          ===================================================== */}
      {selectedNotification && (
        <div
          className="notification-modal-overlay"
          onClick={closeNotificationModal}
        >
          <div
            className="notification-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="notification-modal-header">
              <div className="notification-modal-title">
                <div
                  className={`notification-modal-icon ${selectedNotification.type}`}
                >
                  {(() => {
                    const ModalIcon = selectedNotification.icon;
                    return <ModalIcon size={21} />;
                  })()}
                </div>

                <div>
                  <span>NOTIFICATION DETAILS</span>
                  <h2>{selectedNotification.title}</h2>
                </div>
              </div>

              <button
                type="button"
                className="notification-modal-close"
                onClick={closeNotificationModal}
                aria-label="Close notification details"
              >
                <X size={19} />
              </button>
            </div>

            <div className="notification-modal-body">
              <div className="notification-modal-meta">
                <div>
                  <span>TYPE</span>
                  <strong>
                    {getNotificationTypeLabel(selectedNotification.type)}
                  </strong>
                </div>

                <div>
                  <span>TIME</span>
                  <strong>{selectedNotification.time}</strong>
                </div>

                <div>
                  <span>STATUS</span>
                  <strong className="notification-read-status">
                    <CheckCircle2 size={15} />
                    <span>Read</span>
                  </strong>
                </div>
              </div>

              <div className="notification-modal-message">
                <span>MESSAGE</span>

                <p>{selectedNotification.message}</p>
              </div>

              <div className="notification-modal-note">
                <Bell size={17} />

                <p>
                  This notification is related to your PlanWise project analysis
                  and planning activity.
                </p>
              </div>
            </div>

            <div className="notification-modal-footer">
              <button
                type="button"
                className="notification-modal-close-btn"
                onClick={closeNotificationModal}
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

export default Notifications;
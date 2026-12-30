import BrandMark from "../common/BrandMark";
import { endAdminSession } from "../../services/adminSession";
import {
  MessageSquare,
  LayoutDashboard,
  Users,
  UserRoundCog,
  FolderKanban,
  ClipboardList,
  Activity,
  BrainCircuit,
  Bell,
  Settings,
  LogOut,
} from "lucide-react";

function AdminSidebar() {
  const currentPath = window.location.pathname;

  const handleLogout = () => endAdminSession(false);

  return (
    <aside className="app-sidebar">
      {/* BRAND */}
      <div className="sidebar-brand">
        <a href="/admin/dashboard" className="sidebar-logo">
          <BrandMark className="sidebar-logo-mark" />

          <span className="sidebar-logo-text">
            PlanWise <span>AI</span>
          </span>
        </a>
      </div>

      {/* NAVIGATION */}
      <nav className="sidebar-navigation">
        {/* MAIN */}
        <div className="sidebar-group">
          <span className="sidebar-group-title">MAIN</span>

          <a
            href="/admin/dashboard"
            aria-label="Dashboard"
            aria-current={currentPath === "/admin/dashboard" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/dashboard" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <LayoutDashboard />
            </span>
            <span>Dashboard</span>
          </a>
        </div>

        {/* MANAGEMENT */}
        <div className="sidebar-group">
          <span className="sidebar-group-title">MANAGEMENT</span>

          <a
            href="/admin/users"
            aria-label="Users"
            aria-current={currentPath === "/admin/users" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/users" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <Users />
            </span>
            <span>Users</span>
          </a>

          <a
            href="/admin/employees"
            aria-label="Employees"
            aria-current={currentPath === "/admin/employees" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/employees" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <UserRoundCog />
            </span>
            <span>Employees & Resources</span>
          </a>

          <a
            href="/admin/projects"
            aria-label="Projects"
            aria-current={currentPath === "/admin/projects" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/projects" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <FolderKanban />
            </span>
            <span>Projects</span>
          </a>

          <a
            href="/admin/project-requests"
            aria-label="Project Requests"
            aria-current={currentPath === "/admin/project-requests" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/project-requests" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <ClipboardList />
            </span>
            <span>Project Requests</span>
          </a>
        </div>

        {/* INTELLIGENCE */}
        <div className="sidebar-group">
          <span className="sidebar-group-title">INTELLIGENCE</span>

          <a
            href="/admin/models"
            aria-label="Model Monitoring"
            aria-current={currentPath === "/admin/models" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/models" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <BrainCircuit />
            </span>
            <span>Model Monitoring</span>
          </a>
        </div>

        {/* SYSTEM */}
        <div className="sidebar-group">
          <span className="sidebar-group-title">SYSTEM</span>

          <a
            href="/admin/activity"
            aria-label="Activity Logs"
            aria-current={currentPath === "/admin/activity" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/activity" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <Activity />
            </span>
            <span>Activity Logs</span>
          </a>

          <a
            href="/admin/messages"
            aria-label="Messages"
            aria-current={currentPath === "/admin/messages" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/messages" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <MessageSquare />
            </span>
            <span>Messages</span>
          </a>

          <a
            href="/admin/notifications"
            aria-label="Notifications"
            aria-current={currentPath === "/admin/notifications" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/notifications" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <Bell />
            </span>
            <span>Notifications</span>
          </a>

          <a
            href="/admin/settings"
            aria-label="Settings"
            aria-current={currentPath === "/admin/settings" ? "page" : undefined}
            className={`sidebar-link ${
              currentPath === "/admin/settings" ? "active" : ""
            }`}
          >
            <span className="sidebar-link-icon">
              <Settings />
            </span>
            <span>Settings</span>
          </a>
        </div>
      </nav>

      {/* ADMIN AREA */}
      <div className="sidebar-bottom">
        <div className="sidebar-user">
          <div className="sidebar-user-avatar">A</div>

          <div className="sidebar-user-info">
            <strong>Admin</strong>
            <span>PlanWise Administration</span>
          </div>
        </div>

        {/* LOGOUT */}
        <button
          type="button"
          aria-label="Logout"
          className="sidebar-logout"
          onClick={handleLogout}
        >
          <span className="logout-icon">
            <LogOut />
          </span>
          <span>Logout</span>
        </button>
      </div>
    </aside>
  );
}

export default AdminSidebar;
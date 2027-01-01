import EmployeeMessages from "../pages/employee/EmployeeMessages";
import Messages from "../components/common/Messages";
import AdminLayout from "../layouts/AdminLayout";

import AdminLogin from "../pages/admin/AdminLogin";
import AdminDashboard from "../pages/admin/AdminDashboard";
import AdminUsers from "../pages/admin/AdminUsers";
import AdminEmployees from "../pages/admin/AdminEmployees";
import AdminProjects from "../pages/admin/AdminProjects";
import AdminProjectRequests from "../pages/admin/AdminProjectRequests";
import AdminModels from "../pages/admin/AdminModels";
import AdminActivity from "../pages/admin/AdminActivity";
import AdminNotifications from "../pages/admin/AdminNotifications";
import AdminSettings from "../pages/admin/AdminSettings";

import { useEffect, useState } from "react";
import { watchAdminSession, sessionDue } from "../services/adminSession";
import "./AdminPolish.css";

function AdminInbox() {
  const [staff, setStaff] = useState(false);
  return <>
    <div className="em-inbox-tabs">
      <button className="ecoll-action" aria-pressed={!staff} onClick={() => setStaff(false)}>Users</button>
      <button className="ecoll-action" aria-pressed={staff} onClick={() => setStaff(true)}>Employees</button>
    </div>
    {staff ? <EmployeeMessages admin /> : <Messages admin />}
  </>;
}

const pages = {
  "/admin/dashboard": AdminDashboard,
  "/admin/users": AdminUsers,
  "/admin/employees": AdminEmployees,
  "/admin/messages": AdminInbox,
  "/admin/projects": AdminProjects,
  "/admin/project-requests": AdminProjectRequests,
  "/admin/models": AdminModels,
  "/admin/activity": AdminActivity,
  "/admin/notifications": AdminNotifications,
  "/admin/settings": AdminSettings,
};

function ProtectedAdmin() {
  const [path, setPath] = useState(window.location.pathname);
  useEffect(watchAdminSession, []);
  useEffect(() => {
    function switchPage() {
      setPath(window.location.pathname);
      window.scrollTo(0, 0);
      document.querySelector(".admin-content")?.scrollTo(0, 0);
      document.querySelector(".admin-main")?.scrollTo(0, 0);
    }
    function follow(event) {
      if (
        event.defaultPrevented ||
        event.button !== 0 ||
        event.ctrlKey ||
        event.metaKey ||
        event.shiftKey ||
        event.altKey
      ) {
        return;
      }
      const link = event.target.closest?.("a[href]");
      if (
        !link ||
        link.target ||
        link.hasAttribute("download") ||
        link.origin !== location.origin ||
        !pages[link.pathname] ||
        link.search ||
        link.hash
      ) {
        return;
      }
      event.preventDefault();
      if (link.pathname !== location.pathname) {
        history.pushState(null, "", link.pathname);
        switchPage();
      }
    }
    document.addEventListener("click", follow);
    window.addEventListener("popstate", switchPage);
    window.addEventListener("locationchange", switchPage);
    return () => {
      document.removeEventListener("click", follow);
      window.removeEventListener("popstate", switchPage);
      window.removeEventListener("locationchange", switchPage);
    };
  }, []);
  const token = localStorage.getItem("planwise_access_token");
  if (sessionDue(token)) return null;
  const Page = pages[path] || AdminDashboard;
  return (
    <AdminLayout>
      <Page />
    </AdminLayout>
  );
}

function AdminRoutes() {
  const [pathname, setPathname] = useState(window.location.pathname);

  useEffect(() => {
    const syncPath = () => setPathname(window.location.pathname);
    window.addEventListener("popstate", syncPath);
    window.addEventListener("locationchange", syncPath);
    return () => {
      window.removeEventListener("popstate", syncPath);
      window.removeEventListener("locationchange", syncPath);
    };
  }, []);

  return pathname === "/admin/login" ? <AdminLogin /> : <ProtectedAdmin />;
}

export default AdminRoutes;

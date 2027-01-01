import { useCallback, useEffect, useRef, useState } from "react";
import EmployeeSidebar from "../components/employee/EmployeeSidebar";
import EmployeeTopbar from "../components/employee/EmployeeTopbar";
import {
  EmployeeContext, employeeApi, logout, projectView, sessionToken, tokenKey,
} from "../pages/employee/employeeApi";
import "./EmployeeLayout.css";

export default function EmployeeLayout({ children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const pending = useRef(null);
  const refresh = useCallback(async () => {
    if (!sessionToken()) return logout(true);
    pending.current?.abort();
    const request = new AbortController();
    pending.current = request;
    try {
      const result = await employeeApi("/workspace", "GET", undefined, request.signal);
      if (request.signal.aborted) return;
      const projects = result.projects.map(projectView);
      const notifications = result.notifications.filter(n => !result.dismissed.includes(n.id));
      setData({ ...result, projects, notifications });
      setError("");
    } catch (err) {
      if (!request.signal.aborted) setError(err.message);
    }
  }, []);

  useEffect(() => {
    const update = () => { if (!document.hidden) void refresh(); };
    const changed = event => { if (event.key === tokenKey || event.key === null) location.reload(); };
    const timer = setInterval(update, 30000);
    window.addEventListener("focus", update);
    window.addEventListener("storage", changed);
    window.addEventListener("pageshow", update);
    void refresh();
    return () => {
      clearInterval(timer);
      pending.current?.abort();
      window.removeEventListener("focus", update);
      window.removeEventListener("storage", changed);
      window.removeEventListener("pageshow", update);
    };
  }, [refresh]);

  const warning = error && <div className="lw-error" role="alert">{error} <button onClick={refresh}>Retry</button></div>;
  if (!data) return <main className="lw-loading">{warning || "Loading employee workspace…"}</main>;
  return (
    <EmployeeContext.Provider value={{ ...data, refresh }}>
      <div className="employee-layout">
        <EmployeeSidebar />
        <div className="employee-main">
          <EmployeeTopbar />
          <main className="employee-content">{warning}{children}</main>
        </div>
      </div>
    </EmployeeContext.Provider>
  );
}

import { useEmployee, initials } from "../../pages/employee/employeeApi";
import { Bell } from "lucide-react";

import "./EmployeeTopbar.css";

function EmployeeTopbar() {
  const { profile, notifications } = useEmployee();
  return (
    <header className="employee-topbar">
      <div className="employee-topbar-title">
        <span>PLANWISE AI</span>
        <h2>Employee Workspace</h2>
      </div>

      <div className="employee-topbar-actions">
        <a
          href="/employee/notifications"
          className="employee-topbar-notification"
          title="Notifications"
        >
          <Bell />
          {notifications.some(item => item.unread) && <span className="employee-notification-dot" />}
        </a>

        <div className="employee-topbar-user">
          <div className="employee-topbar-avatar">
            {initials(profile.name)}
          </div>

          <div className="employee-topbar-user-info">
            <strong>{profile.name}</strong>
            <span>{profile.role}</span>
          </div>
        </div>
      </div>
    </header>
  );
}

export default EmployeeTopbar;

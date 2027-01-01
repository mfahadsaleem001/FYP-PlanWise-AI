import { useEmployee, employeeApi, tokenKey, remember } from "./employeeApi";
import { useEffect, useState } from "react";
import {
  ArrowUpRight, Bell, Check, Clock3, Eye, EyeOff, FolderKanban, LockKeyhole,
  MessageSquare, Monitor, Moon, Palette, Save, Settings2, ShieldCheck, Sun,
} from "lucide-react";
import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeSettings.css";

const themes = [["light", Sun], ["dark", Moon], ["system", Monitor]];
const alerts = [
  ["deadlineReminders", "Deadline reminders", Clock3],
  ["projectUpdates", "Project updates", FolderKanban],
  ["messages", "New messages", MessageSquare],
];
const passwordFields = [
  ["currentPassword", "Current password"],
  ["newPassword", "New password"],
  ["confirmPassword", "Confirm new password"],
];

function Panel({ title, icon: Icon, tone, children }) {
  return (
    <section className="ed-card es-panel" style={{ "--tone": `var(--ed-${tone})` }}>
      <h2><Icon size={19} />{title}</h2>
      {children}
    </section>
  );
}

function Appearance() {
  const [theme, setTheme] = useState(() => localStorage.getItem("planwise-theme") || "light");

  useEffect(() => {
    document.documentElement.dataset.theme = theme === "dark" ? "dark" : "light";
  }, [theme]);

  return (
    <Panel title="Workspace appearance" icon={Palette} tone="wine">
      <div className="es-themes" role="group" aria-label="Theme">
        {themes.map(([value, Icon]) => (
          <button key={value} data-mode={value} aria-pressed={theme === value}
            onClick={() => {
              setTheme(value);
              localStorage.setItem("planwise-theme", value);
            }}>
            <span className="es-preview" aria-hidden="true"><i /><i /><i /></span>
            <span><Icon size={16} />{value}{theme === value && <Check size={15} />}</span>
          </button>
        ))}
      </div>
      <p>System uses the light theme, regardless of device settings.</p>
    </Panel>
  );
}

function Notifications() {
  const { preferences, refresh } = useEmployee();
  const [values, setValues] = useState(preferences);
  const [notice, setNotice] = useState("");
  async function save() {
    try {
      await employeeApi("/preferences", "PUT", values);
      await refresh();
      setNotice("Preferences saved.");
    } catch (err) {
      setNotice(err.message);
    }
  }

  return (
    <Panel title="Notification preferences" icon={Bell} tone="indigo">
      <div>
        {alerts.map(([key, label, Icon]) => (
          <button className="es-choice" role="switch" key={key} aria-checked={values[key]}
            onClick={() => {
              setValues({ ...values, [key]: !values[key] });
              setNotice("");
            }}>
            <Icon size={17} />{label}<span aria-hidden="true" />
          </button>
        ))}
      </div>
      <p role="status">{notice || "Choose which updates appear in your notification inbox."}</p>
      <button className="es-primary" onClick={save}><Save size={16} /> Save preferences</button>
    </Panel>
  );
}

function PasswordSettings() {
  const [shown, setShown] = useState({});
  const [notice, setNotice] = useState("");
  async function validate(event) {
    event.preventDefault();
    const form = event.currentTarget;
    const { currentPassword, newPassword, confirmPassword } = Object.fromEntries(new FormData(form));
    if (newPassword !== confirmPassword) return setNotice("The new passwords do not match.");
    if (currentPassword === newPassword) return setNotice("Choose a different new password.");
    try {
      const result = await employeeApi("/change-password", "POST", {
        current: currentPassword, password: newPassword,
      });
      remember(result.access_token, Boolean(localStorage.getItem(tokenKey)));
      form.reset();
      setShown({});
      setNotice("Your password was changed. Other sessions have expired.");
    } catch (err) {
      setNotice(err.message);
    }
  }

  return (
    <Panel title="Password & security" icon={LockKeyhole} tone="gold">
      <p>Confirm your current password to make a change.</p>
      <form onSubmit={validate} onChange={() => setNotice("")} autoComplete="off">
        {passwordFields.map(([key, label]) => (
          <div key={key}>
            <label htmlFor={key}>{label}</label>
            <div className="es-input">
              <input id={key} name={key} type={shown[key] ? "text" : "password"}
                minLength={key === "currentPassword" ? 1 : 8}
                maxLength={key === "currentPassword" ? undefined : 128} required />
              <button type="button" aria-label={(shown[key] ? "Hide " : "Show ") + label.toLowerCase()}
                onClick={() => setShown({ ...shown, [key]: !shown[key] })}>
                {shown[key] ? <EyeOff size={17} /> : <Eye size={17} />}
              </button>
            </div>
          </div>
        ))}
        <p role="status">{notice || "Use 8–128 characters for your new password."}</p>
        <button type="submit" className="es-primary"><ShieldCheck size={16} /> Update password</button>
      </form>
    </Panel>
  );
}

function Access() {
  return (
    <Panel title="Employee access" icon={ShieldCheck} tone="teal">
      <dl>
        <div><dt>Account type</dt><dd>Employee</dd></div>
        <div><dt>Workspace</dt><dd>Employee workspace</dd></div>
        <div><dt>Project access</dt><dd>Assigned projects only</dd></div>
        <div><dt>Administrative access</dt><dd>Not available</dd></div>
      </dl>
      <p>Your administrator manages these permissions.</p>
    </Panel>
  );
}

export default function EmployeeSettings() {
  return (
    <div className="ed-page es-page">
      <header className="planner-header">
        <div className="planner-date"><Settings2 size={38} /><span>Preferences</span></div>
        <div className="planner-copy">
          <span>Employee workspace</span>
          <h1>Settings</h1>
          <p>Choose your theme, manage alerts and review your account access.</p>
        </div>
        <a href="/employee/profile">View profile <ArrowUpRight size={16} /></a>
      </header>
      <div className="es-columns">
        <div><Appearance /><Notifications /></div>
        <div><PasswordSettings /><Access /></div>
      </div>
    </div>
  );
}

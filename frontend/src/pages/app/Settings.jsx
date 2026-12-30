import { useState } from "react";
import {
  ArrowUpRight,
  Bell,
  Check,
  Database,
  FileDown,
  RotateCcw,
  ShieldCheck,
  Sliders,
  Trash2,
  X,
} from "lucide-react";
import { Page, Modal } from "./WorkspaceUI";
import { useWorkspace, useSave } from "../../services/workspace";
import "./Settings.css";

const DEFAULT_SETTINGS = {
  theme: "light",
  compact: false,
  auto_save: false,
  email_alerts: false,
  project_alerts: true,
  risk_alerts: true,
  format: "PDF",
};

const INTERFACE_TOGGLES = [
  {
    key: "compact",
    title: "Compact spacing",
    hint: "Tighten card and table padding across workspace views.",
  },
  {
    key: "auto_save",
    title: "Auto-save estimate drafts on this device",
    hint: "Store in-progress estimate inputs locally in this browser.",
  },
];

const NOTIFICATION_OPTIONS = [
  {
    key: "email_alerts",
    title: "Email me about admin replies and request decisions",
    hint: "Receive email updates when an administrator responds.",
  },
  {
    key: "project_alerts",
    title: "Project and team updates",
    hint: "Stay notified on project assignment and progress changes.",
  },
  {
    key: "risk_alerts",
    title: "High-risk and staffing gap alerts",
    hint: "Get alerted when risk scores or resource gaps are flagged.",
  },
];

const DATA_LINKS = [
  { label: "Projects", url: "projects", isTotal: true },
  { label: "Estimates", url: "dashboard" },
  { label: "Risk reviews", url: "risks" },
  { label: "Recommendations", url: "recommendations" },
  { label: "Reports", url: "reports" },
];

export default function Settings() {
  const { settings, projects, user } = useWorkspace();
  const { save, busy, notice } = useSave();

  const [manage, setManage] = useState(false);
  const [draft, setDraft] = useState(null);

  const projectList = Array.isArray(projects) ? projects : [];
  const completedCount = projectList.filter((p) => p.result).length;
  const values = draft || settings || DEFAULT_SETTINGS;
  const hasUnsavedChanges = Boolean(draft);

  const change = (key, value) => setDraft({ ...values, [key]: value });

  const saveSettings = () =>
    save("/settings", "PUT", values, "Preferences saved", () => setDraft(null));

  const clearPreferences = () =>
    save("/settings", "PUT", {}, "Preferences cleared", () => {
      if (user?.id) {
        localStorage.removeItem(`pw-draft-${user.id}`);
      }
      setDraft(null);
      setManage(false);
    });

  return (
    <Page
      title="Settings"
      label="Account preferences"
      description="Preferences are saved to your account across devices."
      action={
        <div className="settings-header-actions">
          {hasUnsavedChanges && (
            <span className="settings-unsaved-badge">Unsaved changes</span>
          )}
          <button
            type="button"
            className="settings-reset-btn"
            disabled={busy || !hasUnsavedChanges}
            onClick={() => setDraft(null)}
          >
            <X size={15} aria-hidden="true" />
            <span>Discard edits</span>
          </button>
          <button
            type="button"
            className="settings-save-btn"
            disabled={busy || !hasUnsavedChanges}
            onClick={saveSettings}
          >
            <Check size={15} aria-hidden="true" />
            <span>{busy ? "Saving..." : "Save changes"}</span>
          </button>
        </div>
      }
    >
      <div className={`settings-page${values.compact ? " is-compact" : ""}`}>
        {notice && <div className="settings-notice">{notice}</div>}

        <fieldset className="settings-fieldset" disabled={busy}>
          <div className="settings-layout-grid">
            {/* LEFT COLUMN: INTERFACE & REPORTS */}
            <section className="settings-panel">
              <div className="settings-panel-head">
                <div className="settings-icon-box" aria-hidden="true">
                  <Sliders size={18} />
                </div>
                <div>
                  <span className="settings-eyebrow">Appearance &amp; Exports</span>
                  <h2>Interface preferences</h2>
                </div>
              </div>

              <div className="settings-group">
                <div className="settings-control-row">
                  <div className="settings-control-copy">
                    <label htmlFor="settings-theme-select">Interface theme</label>
                    <span>System uses the light theme, regardless of device settings.</span>
                  </div>
                  <select
                    id="settings-theme-select"
                    className="settings-select"
                    aria-label="Interface Theme"
                    value={values.theme}
                    onChange={(e) => change("theme", e.target.value)}
                  >
                    <option value="light">Light</option>
                    <option value="dark">Dark</option>
                    <option value="system">System (Light)</option>
                  </select>
                </div>

                {INTERFACE_TOGGLES.map(({ key, title, hint }) => (
                  <label className="settings-toggle-row" key={key}>
                    <div className="settings-control-copy">
                      <strong>{title}</strong>
                      <span>{hint}</span>
                    </div>
                    <span className="settings-switch">
                      <input
                        type="checkbox"
                        checked={Boolean(values[key])}
                        onChange={(e) => change(key, e.target.checked)}
                      />
                      <span className="settings-switch-track" aria-hidden="true" />
                    </span>
                  </label>
                ))}
              </div>

              <div className="settings-divider" />

              <div className="settings-panel-head">
                <div className="settings-icon-box" aria-hidden="true">
                  <FileDown size={18} />
                </div>
                <div>
                  <span className="settings-eyebrow">Exports</span>
                  <h2>Reports</h2>
                </div>
              </div>

              <div className="settings-group">
                <div className="settings-control-row">
                  <div className="settings-control-copy">
                    <label htmlFor="settings-format-select">
                      Default download format
                    </label>
                    <span>Used when exporting project reports.</span>
                  </div>
                  <select
                    id="settings-format-select"
                    className="settings-select"
                    value={values.format}
                    onChange={(e) => change("format", e.target.value)}
                  >
                    <option value="PDF">PDF</option>
                    <option value="TXT">TXT</option>
                  </select>
                </div>
              </div>
            </section>

            {/* RIGHT COLUMN: NOTIFICATIONS */}
            <section className="settings-panel">
              <div className="settings-panel-head">
                <div className="settings-icon-box" aria-hidden="true">
                  <Bell size={18} />
                </div>
                <div>
                  <span className="settings-eyebrow">Alerts</span>
                  <h2>Notification preferences</h2>
                </div>
              </div>

              <div className="settings-group">
                {NOTIFICATION_OPTIONS.map(({ key, title, hint }) => (
                  <label className="settings-toggle-row" key={key}>
                    <div className="settings-control-copy">
                      <strong>{title}</strong>
                      <span>{hint}</span>
                    </div>
                    <span className="settings-switch">
                      <input
                        type="checkbox"
                        checked={Boolean(values[key])}
                        onChange={(e) => change(key, e.target.checked)}
                      />
                      <span className="settings-switch-track" aria-hidden="true" />
                    </span>
                  </label>
                ))}
              </div>

              <p className="settings-callout">
                Admin replies and request decisions always appear in Notifications.
              </p>

              <footer className="settings-panel-footer">
                <a className="settings-inline-link" href="/app/profile">
                  <span>Account security</span>
                  <ArrowUpRight size={14} aria-hidden="true" />
                </a>
                <button
                  type="button"
                  className="settings-secondary-btn"
                  onClick={() => setDraft({ ...DEFAULT_SETTINGS })}
                >
                  <RotateCcw size={14} aria-hidden="true" />
                  <span>Restore defaults</span>
                </button>
              </footer>
            </section>
          </div>
        </fieldset>

        {/* BOTTOM FULL-WIDTH SECTION: ACCOUNT PROTECTION & DATA */}
        <section className="settings-panel">
          <div className="settings-panel-head">
            <div className="settings-icon-box" aria-hidden="true">
              <ShieldCheck size={18} />
            </div>
            <div>
              <span className="settings-eyebrow">Security &amp; Storage</span>
              <h2>Account protection &amp; data</h2>
            </div>
          </div>

          <div className="settings-account-grid">
            <div className="settings-account-tile">
              <div className="settings-control-copy">
                <strong>Password and personal information</strong>
                <span>Update your profile details and account credentials.</span>
              </div>
              <a className="settings-secondary-btn" href="/app/profile">
                <span>Manage account</span>
                <ArrowUpRight size={14} aria-hidden="true" />
              </a>
            </div>

            <div className="settings-account-tile">
              <div className="settings-control-copy">
                <strong>Saved projects, estimates and reports</strong>
                <span>Review workspace records or reset saved preferences.</span>
              </div>
              <button
                type="button"
                className="settings-secondary-btn"
                onClick={() => setManage(true)}
              >
                <Database size={14} aria-hidden="true" />
                <span>Manage project data</span>
              </button>
            </div>
          </div>
        </section>

        {/* PROJECT DATA MODAL */}
        {manage && (
          <Modal title="Manage project data" close={() => setManage(false)}>
            <div className="settings-modal-content">
              <div className="settings-account-pill">
                <span>Signed in as</span>
                <strong>{user?.email || "—"}</strong>
              </div>

              <div className="settings-data-grid">
                {DATA_LINKS.map(({ label, url, isTotal }) => (
                  <a
                    key={url}
                    className="settings-data-tile"
                    href={`/app/${url}`}
                  >
                    <span>{label}</span>
                    <strong>{isTotal ? projectList.length : completedCount}</strong>
                  </a>
                ))}
              </div>

              <p className="settings-callout">
                Clear saved preferences and the local draft without deleting
                projects, reports or messages.
              </p>

              {notice && <div className="settings-notice">{notice}</div>}

              <footer className="settings-modal-footer">
                <button
                  type="button"
                  className="settings-secondary-btn"
                  onClick={() => setManage(false)}
                >
                  Close
                </button>
                <button
                  type="button"
                  className="settings-danger-btn"
                  disabled={busy}
                  onClick={clearPreferences}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Clear saved preferences</span>
                </button>
              </footer>
            </div>
          </Modal>
        )}
      </div>
    </Page>
  );
}
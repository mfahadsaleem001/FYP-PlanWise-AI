import { useEffect, useState } from "react";
import { useToast } from "../../components/common/ToastProvider";
import {
  Bell,
  CheckCircle2,
  Database,
  FileSpreadsheet,
  LayoutGrid,
  Mail,
  Palette,
  RotateCcw,
  Save,
  Settings as SettingsIcon,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import "./Settings.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const STORAGE_KEYS = {
  theme: THEME_STORAGE_KEY,
  analysis: "planwise-project-analysis-notifications",
  email: "planwise-email-notifications",
  risks: "planwise-risk-alerts",
  compactSpacing: "planwise-compact-spacing",
  defaultReportFormat: "planwise-default-report-format",
};

function resolveInitialTheme() {
  if (typeof window === "undefined") return "light";
  const saved =
    localStorage.getItem(THEME_STORAGE_KEY) ||
    localStorage.getItem(ADMIN_THEME_STORAGE_KEY);
  if (saved === "light" || saved === "dark" || saved === "system") {
    return saved;
  }
  return "light";
}

function applyThemeToDocument(selectedTheme) {
  if (typeof document === "undefined") return;
  const root = document.documentElement;

  if (selectedTheme === "system") {
    const prefersDark =
      window.matchMedia &&
      window.matchMedia("(prefers-color-scheme: dark)").matches;
    root.setAttribute("data-theme", prefersDark ? "dark" : "light");
  } else {
    root.setAttribute("data-theme", selectedTheme);
  }
}

function Settings() {
  const toastContext = useToast ? useToast() : null;
  const notify = (message, type = "success") => {
    if (toastContext && typeof toastContext.showToast === "function") {
      toastContext.showToast(message, type);
    }
  };

  // ============================================================
  // PREFERENCE STATES
  // ============================================================

  const [theme, setTheme] = useState(resolveInitialTheme);

  const [compactSpacing, setCompactSpacing] = useState(() => {
    return localStorage.getItem(STORAGE_KEYS.compactSpacing) === "true";
  });

  const [defaultReportFormat, setDefaultReportFormat] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.defaultReportFormat);
    return saved === "TXT" ? "TXT" : "PDF";
  });

  const [projectAnalysisUpdates, setProjectAnalysisUpdates] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.analysis);
    return saved === null ? true : saved === "true";
  });

  const [emailNotifications, setEmailNotifications] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.email);
    return saved === null ? true : saved === "true";
  });

  const [riskAlerts, setRiskAlerts] = useState(() => {
    const saved = localStorage.getItem(STORAGE_KEYS.risks);
    return saved === null ? true : saved === "true";
  });

  const [showDataModal, setShowDataModal] = useState(false);

  // ============================================================
  // THEME SYNC & ESCAPE KEY
  // ============================================================

  useEffect(() => {
    applyThemeToDocument(theme);
    localStorage.setItem(STORAGE_KEYS.theme, theme);

    if (theme !== "system" || !window.matchMedia) return undefined;

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const handleSystemChange = () => applyThemeToDocument("system");
    mediaQuery.addEventListener("change", handleSystemChange);
    return () => mediaQuery.removeEventListener("change", handleSystemChange);
  }, [theme]);

  useEffect(() => {
    if (!showDataModal) return undefined;
    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setShowDataModal(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showDataModal]);

  // ============================================================
  // ACTIONS
  // ============================================================

  const handleSaveChanges = () => {
    localStorage.setItem(
      STORAGE_KEYS.analysis,
      String(projectAnalysisUpdates)
    );
    localStorage.setItem(STORAGE_KEYS.email, String(emailNotifications));
    localStorage.setItem(STORAGE_KEYS.risks, String(riskAlerts));
    localStorage.setItem(STORAGE_KEYS.compactSpacing, String(compactSpacing));
    localStorage.setItem(STORAGE_KEYS.defaultReportFormat, defaultReportFormat);
    localStorage.setItem(STORAGE_KEYS.theme, theme);

    notify("Settings saved successfully.", "success");
  };

  const handleResetDefaults = () => {
    setTheme("light");
    setCompactSpacing(false);
    setDefaultReportFormat("PDF");
    setProjectAnalysisUpdates(true);
    setEmailNotifications(true);
    setRiskAlerts(true);

    localStorage.setItem(STORAGE_KEYS.theme, "light");
    localStorage.setItem(STORAGE_KEYS.compactSpacing, "false");
    localStorage.setItem(STORAGE_KEYS.defaultReportFormat, "PDF");
    localStorage.setItem(STORAGE_KEYS.analysis, "true");
    localStorage.setItem(STORAGE_KEYS.email, "true");
    localStorage.setItem(STORAGE_KEYS.risks, "true");

    notify("Settings reset to defaults.", "success");
  };

  const handleClearSavedPreferences = () => {
    Object.values(STORAGE_KEYS).forEach((key) => localStorage.removeItem(key));
    setTheme("light");
    setCompactSpacing(false);
    setDefaultReportFormat("PDF");
    setProjectAnalysisUpdates(true);
    setEmailNotifications(true);
    setRiskAlerts(true);
    setShowDataModal(false);

    notify("Saved workspace preferences cleared.", "success");
  };

  return (
    <div
      className={`settings-page ${compactSpacing ? "is-compact" : ""}`}
    >
      {/* PAGE HEADER */}
      <div
        className="settings-header stg-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="page-eyebrow">ACCOUNT PREFERENCES</span>
          <h1>Settings</h1>
          <p>
            Manage your workspace behavior, notifications, appearance, and
            project data options.
          </p>
        </div>

        <div className="settings-header-actions">
          <button
            type="button"
            className="settings-reset-btn"
            onClick={handleResetDefaults}
          >
            <RotateCcw size={15} />
            <span>Reset</span>
          </button>

          <button
            type="button"
            className="settings-save-btn"
            onClick={handleSaveChanges}
          >
            <Save size={16} />
            <span>Save Changes</span>
          </button>
        </div>
      </div>

      {/* ACCOUNT PREFERENCES */}
      <section
        className="settings-section stg-anim-enter"
        style={{ "--section-delay": "70ms" }}
      >
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">ACCOUNT</span>
            <h2>Account Preferences</h2>
            <p>Control how your PlanWise AI workspace operates.</p>
          </div>
        </div>

        <div
          className="settings-card stg-anim-card"
          style={{ "--card-delay": "90ms" }}
        >
          <div className="settings-card-icon">
            <SettingsIcon size={20} />
          </div>

          <div className="settings-card-content">
            <h3>Workspace Experience</h3>
            <p>
              Keep your workspace focused on project estimation, risk
              identification, recommendations, and planning reports.
            </p>
          </div>

          <span className="settings-status">
            <CheckCircle2 size={14} />
            <span>Active</span>
          </span>
        </div>
      </section>

      {/* NOTIFICATION PREFERENCES */}
      <section
        className="settings-section stg-anim-enter"
        style={{ "--section-delay": "140ms" }}
      >
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">NOTIFICATIONS</span>
            <h2>Notification Preferences</h2>
            <p>Choose which estimation and project alerts you receive.</p>
          </div>
        </div>

        <div className="settings-options-card">
          <div className="settings-option">
            <div className="settings-option-icon">
              <Bell size={18} />
            </div>

            <div className="settings-option-content">
              <strong>Project Analysis Updates</strong>
              <span>
                Get notified when project estimation or analysis finishes.
              </span>
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={projectAnalysisUpdates}
                onChange={(event) =>
                  setProjectAnalysisUpdates(event.target.checked)
                }
              />
              <span />
            </label>
          </div>

          <div className="settings-option">
            <div className="settings-option-icon">
              <Mail size={18} />
            </div>

            <div className="settings-option-content">
              <strong>Email Notifications</strong>
              <span>Receive summary updates and account notices by email.</span>
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={emailNotifications}
                onChange={(event) => setEmailNotifications(event.target.checked)}
              />
              <span />
            </label>
          </div>

          <div className="settings-option">
            <div className="settings-option-icon">
              <ShieldCheck size={18} />
            </div>

            <div className="settings-option-content">
              <strong>Risk Alerts</strong>
              <span>
                Alert when high-severity risks or resource capacity gaps are
                detected.
              </span>
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={riskAlerts}
                onChange={(event) => setRiskAlerts(event.target.checked)}
              />
              <span />
            </label>
          </div>
        </div>
      </section>

      {/* APPEARANCE */}
      <section
        className="settings-section stg-anim-enter"
        style={{ "--section-delay": "210ms" }}
      >
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">APPEARANCE</span>
            <h2>Interface Preferences</h2>
            <p>Customize visual theme, layout spacing, and export defaults.</p>
          </div>
        </div>

        <div className="settings-options-card">
          <div className="settings-option">
            <div className="settings-option-icon">
              <Palette size={18} />
            </div>

            <div className="settings-option-content">
              <strong>Interface Theme</strong>
              <span>Switch between Light, Dark, or System appearance.</span>
            </div>

            <select
              className="settings-select settings-select-compact"
              value={theme}
              onChange={(event) => setTheme(event.target.value)}
              aria-label="Interface Theme"
            >
              <option value="light">Light</option>
              <option value="dark">Dark</option>
              <option value="system">System</option>
            </select>
          </div>

          <div className="settings-option">
            <div className="settings-option-icon">
              <LayoutGrid size={18} />
            </div>

            <div className="settings-option-content">
              <strong>Compact Card Spacing</strong>
              <span>Tighten vertical spacing across settings sections.</span>
            </div>

            <label className="settings-toggle">
              <input
                type="checkbox"
                checked={compactSpacing}
                onChange={(event) => setCompactSpacing(event.target.checked)}
              />
              <span />
            </label>
          </div>

          <div className="settings-option">
            <div className="settings-option-icon">
              <FileSpreadsheet size={18} />
            </div>

            <div className="settings-option-content">
              <strong>Default Report Format</strong>
              <span>Preferred file format when exporting planning reports.</span>
            </div>

            <select
              className="settings-select settings-select-compact"
              value={defaultReportFormat}
              onChange={(event) => setDefaultReportFormat(event.target.value)}
              aria-label="Default Report Format"
            >
              <option value="PDF">PDF</option>
              <option value="TXT">TXT</option>
            </select>
          </div>
        </div>
      </section>

      {/* SECURITY & DATA */}
      <section
        className="settings-section stg-anim-enter"
        style={{ "--section-delay": "280ms" }}
      >
        <div className="section-heading">
          <div>
            <span className="section-eyebrow">SECURITY &amp; DATA</span>
            <h2>Account Protection &amp; Data</h2>
            <p>
              Review account protection status and manage saved workspace data.
            </p>
          </div>
        </div>

        <div className="settings-security-grid">
          <div
            className="settings-security-card stg-anim-card"
            style={{ "--card-delay": "300ms" }}
          >
            <div className="security-setting-icon">
              <ShieldCheck size={19} />
            </div>

            <div>
              <h3>Account Protection</h3>
              <p>
                Session and workspace preferences are protected with standard
                account security controls.
              </p>

              <span className="security-active">
                <CheckCircle2 size={14} />
                <span>Protected</span>
              </span>
            </div>
          </div>
        </div>

        <div
          className="settings-data-card stg-anim-card"
          style={{ "--card-delay": "330ms" }}
        >
          <div className="settings-data-icon">
            <Database size={20} />
          </div>

          <div className="settings-data-content">
            <h3>Project Data</h3>
            <p>
              Saved projects, cost and effort estimates, risks, recommendations,
              and exported reports linked to your workspace.
            </p>
          </div>

          <button
            type="button"
            className="settings-secondary-btn"
            onClick={() => setShowDataModal(true)}
          >
            Manage Data
          </button>
        </div>
      </section>

      {/* INFORMATION NOTE */}
      <div
        className="settings-info-note stg-anim-enter"
        style={{ "--section-delay": "340ms" }}
      >
        <ShieldCheck size={20} />

        <div>
          <strong>Consistent Workspace Preferences</strong>
          <p>
            Theme, alert toggles, and preference choices stay synchronized
            across your PlanWise session.
          </p>
        </div>
      </div>

      {/* MANAGE DATA MODAL */}
      {showDataModal && (
        <div
          className="settings-modal-overlay"
          onClick={() => setShowDataModal(false)}
        >
          <div
            className="settings-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="settings-modal-header">
              <div>
                <span className="section-eyebrow">DATA &amp; PRIVACY</span>
                <h2>Manage Project Data</h2>
              </div>

              <button
                type="button"
                className="settings-modal-close"
                onClick={() => setShowDataModal(false)}
                aria-label="Close modal"
              >
                <X size={18} />
              </button>
            </div>

            <div className="settings-modal-body">
              <div className="settings-modal-icon">
                <Database size={22} />
              </div>

              <h3>Your PlanWise Project Data</h3>
              <p>
                Your workspace organizes estimation inputs and generated outputs
                across these areas:
              </p>

              <div className="settings-data-list">
                <div>
                  <strong>Projects</strong>
                  <span>Saved project briefs, scope notes, and timelines.</span>
                </div>

                <div>
                  <strong>Estimates</strong>
                  <span>
                    Cost, effort, duration, complexity, and team planning
                    breakdowns.
                  </span>
                </div>

                <div>
                  <strong>Risks &amp; Recommendations</strong>
                  <span>
                    Identified project risks, mitigation steps, and planning
                    guidance.
                  </span>
                </div>

                <div>
                  <strong>Reports</strong>
                  <span>
                    Formatted PDF and TXT planning reports ready for review or
                    export.
                  </span>
                </div>
              </div>
            </div>

            <div className="settings-modal-footer settings-modal-footer-split">
              <button
                type="button"
                className="settings-danger-btn"
                onClick={handleClearSavedPreferences}
              >
                <Trash2 size={15} />
                <span>Clear Saved Preferences</span>
              </button>

              <button
                type="button"
                className="settings-secondary-btn"
                onClick={() => setShowDataModal(false)}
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

export default Settings;
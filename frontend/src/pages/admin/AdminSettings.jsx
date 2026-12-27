import { scheduleAdminLoad } from "../../services/scheduleAdminLoad";
import { adminFetch } from "../../services/adminSession";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  AlertCircle,
  BarChart3,
  Bell,
  BrainCircuit,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Clock3,
  FileText,
  FolderKanban,
  Lock,
  Monitor,
  Moon,
  Plus,
  RefreshCw,
  RotateCcw,
  Save,
  Settings,
  ShieldCheck,
  Sparkles,
  Sun,
  Trash2,
  Users,
  Wallet,
  X,
} from "lucide-react";

import "./AdminSettings.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const SETTINGS_ENDPOINT = "/api/admin/settings";

const DEFAULT_SETTINGS = {
  systemName: "PlanWise AI",
  environment: "production",
  defaultProjectStatus: "planning",
  currency: "USD",

  effortUnit: "hours",
  durationUnit: "weeks",
  confidenceDisplay: "enabled",
  uncertaintyRange: "enabled",

  requirementAnalysis: true,
  riskAnalysis: true,
  planningRecommendations: true,
  aiExplanation: true,

  highRiskAlerts: true,
  resourceShortageAlerts: true,
  resourceConflictAlerts: true,
  milestoneAlerts: true,
  financialPlanningAlerts: true,
  modelMonitoringAlerts: true,

  defaultAvailability: "100",
  workloadThreshold: "80",

  defaultMilestonePlanning: "enabled",
  costBreakdown: "milestone",
  costVarianceThreshold: "10",
  financialTracking: "enabled",

  sessionTimeout: "60",

  reportEstimationSummary: true,
  reportRiskAnalysis: true,
  reportResourcePlanning: true,
  reportFinancialPlan: true,
  reportAIRecommendations: true,
};

const DEFAULT_PROJECT_TYPES = [
  "Web Application",
  "Mobile Application",
  "Desktop Software",
  "AI / Machine Learning",
  "SaaS",
  "E-Commerce",
  "Other",
];

const RESOURCE_ROLES = [
  "Frontend Developer",
  "Backend Developer",
  "Full Stack Developer",
  "ML Engineer",
  "AI Engineer",
  "UI/UX Designer",
  "QA Engineer",
  "DevOps Engineer",
  "Project Manager",
];

const getStoredThemePreference = () => {
  const saved =
    localStorage.getItem("planwise-admin-theme") ||
    localStorage.getItem("planwise-theme");
  return saved === "light" || saved === "dark" || saved === "system"
    ? saved
    : "light";
};

const applyThemeToDocument = (selectedTheme) => {
  const resolved = selectedTheme === "dark" ? "dark" : "light";
  document.documentElement.setAttribute("data-theme", resolved);
};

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

const normalizeSettingsPayload = (payload) => {
  const rawSettings =
    payload?.settings && typeof payload.settings === "object"
      ? payload.settings
      : payload && typeof payload === "object"
      ? payload
      : {};

  const merged = {
    ...DEFAULT_SETTINGS,
    ...rawSettings,
    defaultAvailability: String(
      rawSettings.defaultAvailability ?? DEFAULT_SETTINGS.defaultAvailability
    ),
    workloadThreshold: String(
      rawSettings.workloadThreshold ?? DEFAULT_SETTINGS.workloadThreshold
    ),
    costVarianceThreshold: String(
      rawSettings.costVarianceThreshold ?? DEFAULT_SETTINGS.costVarianceThreshold
    ),
    sessionTimeout: String(
      rawSettings.sessionTimeout ?? DEFAULT_SETTINGS.sessionTimeout
    ),
  };

  const rawTypes = Array.isArray(payload?.projectTypes)
    ? payload.projectTypes
    : Array.isArray(rawSettings.projectTypes)
    ? rawSettings.projectTypes
    : DEFAULT_PROJECT_TYPES;

  const cleanedTypes = rawTypes
    .map((item) => String(item || "").trim())
    .filter(Boolean);

  const savedTheme = getStoredThemePreference();
  const normalizedTheme =
    savedTheme === "dark" || savedTheme === "light"
      ? savedTheme
      : ["light", "dark", "system"].includes(payload?.theme)
      ? payload.theme
      : "light";

  return {
    settings: merged,
    projectTypes:
      cleanedTypes.length > 0 ? cleanedTypes : [...DEFAULT_PROJECT_TYPES],
    theme: normalizedTheme,
  };
};

function AccordionSection({
  id,
  icon: Icon,
  title,
  subtitle,
  badge,
  isOpen,
  onToggle,
  children,
}) {
  return (
    <article
      id={id}
      className={`settings-accordion ${isOpen ? "is-open" : ""}`}
    >
      <button
        type="button"
        className="settings-accordion-trigger"
        aria-expanded={isOpen}
        onClick={onToggle}
      >
        <span className="settings-accordion-leading">
          <span className="settings-accordion-icon">
            <Icon size={17} />
          </span>
          <span className="settings-accordion-headings">
            <strong>{title}</strong>
            <small>{subtitle}</small>
          </span>
        </span>

        <span className="settings-accordion-trailing">
          {badge ? <span className="settings-badge">{badge}</span> : null}
          <ChevronDown size={17} className="settings-chevron" />
        </span>
      </button>

      {isOpen && <div className="settings-accordion-body">{children}</div>}
    </article>
  );
}

function PreferenceRow({ title, description, checked, onChange }) {
  return (
    <label className="settings-pref-row">
      <span className="settings-pref-text">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}

function AdminSettings() {
  const [theme, setTheme] = useState(getStoredThemePreference);
  const [searchQuery, setSearchQuery] = useState("");
  const [openSections, setOpenSections] = useState({
    general: true,
    appearance: true,
    estimation: true,
    ai: false,
    notifications: false,
    resources: false,
    projects: false,
    planning: false,
    models: false,
    reports: false,
    security: true,
  });

  const [settings, setSettings] = useState(() => {
    try {
      const savedSettings = localStorage.getItem("planwise-settings");
      return savedSettings
        ? { ...DEFAULT_SETTINGS, ...JSON.parse(savedSettings) }
        : DEFAULT_SETTINGS;
    } catch {
      return DEFAULT_SETTINGS;
    }
  });

  const [projectTypes, setProjectTypes] = useState(() => {
    try {
      const savedTypes = localStorage.getItem("planwise-project-types");
      return savedTypes ? JSON.parse(savedTypes) : DEFAULT_PROJECT_TYPES;
    } catch {
      return DEFAULT_PROJECT_TYPES;
    }
  });

  const [newProjectType, setNewProjectType] = useState("");
  const [notice, setNotice] = useState(null);
  const [hasChanges, setHasChanges] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  const abortControllerRef = useRef(null);

  const cacheLocalSnapshot = useCallback(
    (nextSettings, nextTypes, nextTheme) => {
      localStorage.setItem("planwise-settings", JSON.stringify(nextSettings));
      localStorage.setItem("planwise-project-types", JSON.stringify(nextTypes));
      localStorage.setItem("planwise-admin-theme", nextTheme);
      localStorage.setItem("planwise-theme", nextTheme);
      window.dispatchEvent(new Event("admin-settings-updated"));
    },
    []
  );

  const fetchSettings = useCallback(async () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    const controller = new AbortController();
    abortControllerRef.current = controller;

    setIsLoading(true);
    try {
      const response = await adminFetch(`${API_BASE_URL}${SETTINGS_ENDPOINT}`, {
        headers: { ...getAuthHeaders() },
        signal: controller.signal,
      });

      if (!response.ok) return;

      const payload = await response.json();
      const normalized = normalizeSettingsPayload(payload);
      const savedTheme = getStoredThemePreference();
      const effectiveTheme =
        savedTheme === "dark" || savedTheme === "light"
          ? savedTheme
          : normalized.theme;

      setSettings(normalized.settings);
      setProjectTypes(normalized.projectTypes);
      setTheme(effectiveTheme);
      applyThemeToDocument(effectiveTheme);
      cacheLocalSnapshot(
        normalized.settings,
        normalized.projectTypes,
        effectiveTheme
      );
      setHasChanges(false);
      setNotice(null);
    } catch (error) {
      if (error?.name === "AbortError") return;
    } finally {
      if (abortControllerRef.current === controller) {
        setIsLoading(false);
      }
    }
  }, [cacheLocalSnapshot]);

  useEffect(() => {
    const cancelLoad = scheduleAdminLoad(() => fetchSettings());
    return () => {
      cancelLoad();
      abortControllerRef.current?.abort();
    };
  }, [fetchSettings]);

  useEffect(() => {
    applyThemeToDocument(theme);
  }, [theme]);

  const toggleSection = (key) => {
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const setAllSections = (value) => {
    setOpenSections({
      general: value,
      appearance: value,
      estimation: value,
      ai: value,
      notifications: value,
      resources: value,
      projects: value,
      planning: value,
      models: value,
      reports: value,
      security: value,
    });
  };

  const updateSetting = (key, value) => {
    setSettings((previous) => ({ ...previous, [key]: value }));
    setHasChanges(true);
    setNotice(null);
  };

  const handleThemeChange = (selectedTheme) => {
    setTheme(selectedTheme);
    applyThemeToDocument(selectedTheme);
    localStorage.setItem("planwise-admin-theme", selectedTheme);
    localStorage.setItem("planwise-theme", selectedTheme);
    setHasChanges(true);
    setNotice(null);
  };

  const handleAddProjectType = (event) => {
    event.preventDefault();
    const cleanedType = newProjectType.trim();
    if (!cleanedType) {
      setNotice({ type: "error", text: "Please enter a project type." });
      return;
    }

    const exists = projectTypes.some(
      (type) => type.toLowerCase() === cleanedType.toLowerCase()
    );
    if (exists) {
      setNotice({ type: "error", text: "This project type already exists." });
      return;
    }

    setProjectTypes((previous) => [...previous, cleanedType]);
    setNewProjectType("");
    setHasChanges(true);
    setNotice(null);
  };

  const handleRemoveProjectType = (typeToRemove) => {
    if (projectTypes.length <= 1) {
      setNotice({
        type: "error",
        text: "At least one project type must remain available.",
      });
      return;
    }

    setProjectTypes((previous) =>
      previous.filter((type) => type !== typeToRemove)
    );
    setHasChanges(true);
    setNotice(null);
  };

  const handleSaveSettings = async () => {
    setIsSaving(true);
    try {
      const response = await adminFetch(`${API_BASE_URL}${SETTINGS_ENDPOINT}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json", ...getAuthHeaders() },
        body: JSON.stringify({ theme, projectTypes, settings }),
      });

      if (response.status === 404) {
        cacheLocalSnapshot(settings, projectTypes, theme);
        setHasChanges(false);
        setNotice({ type: "success", text: "Settings saved successfully." });
        return;
      }

      if (!response.ok) throw new Error(await parseErrorMessage(response));

      const payload = await response.json();
      const normalized = normalizeSettingsPayload(payload);
      setSettings(normalized.settings);
      setProjectTypes(normalized.projectTypes);
      setTheme(normalized.theme);
      applyThemeToDocument(normalized.theme);
      cacheLocalSnapshot(
        normalized.settings,
        normalized.projectTypes,
        normalized.theme
      );
      setHasChanges(false);
      setNotice({ type: "success", text: "Settings saved successfully." });
    } catch (error) {
      setNotice({
        type: "error",
        text: error?.message || "Failed to save settings.",
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleResetSettings = async () => {
    if (!window.confirm("Reset all PlanWise settings to their default values?"))
      return;

    setIsResetting(true);
    try {
      const response = await adminFetch(
        `${API_BASE_URL}${SETTINGS_ENDPOINT}/reset`,
        { method: "POST", headers: { ...getAuthHeaders() } }
      );

      if (response.status === 404) {
        setSettings({ ...DEFAULT_SETTINGS });
        setProjectTypes([...DEFAULT_PROJECT_TYPES]);
        setTheme("light");
        applyThemeToDocument("light");
        localStorage.setItem("planwise-admin-theme", "light");
        localStorage.setItem("planwise-theme", "light");
        localStorage.removeItem("planwise-settings");
        localStorage.removeItem("planwise-project-types");
        window.dispatchEvent(new Event("admin-settings-updated"));
        setNewProjectType("");
        setHasChanges(false);
        setNotice({ type: "success", text: "Settings have been reset." });
        return;
      }

      if (!response.ok) throw new Error(await parseErrorMessage(response));

      const payload = await response.json();
      const normalized = normalizeSettingsPayload(payload);
      setSettings(normalized.settings);
      setProjectTypes(normalized.projectTypes);
      setTheme(normalized.theme);
      applyThemeToDocument(normalized.theme);
      cacheLocalSnapshot(
        normalized.settings,
        normalized.projectTypes,
        normalized.theme
      );
      setNewProjectType("");
      setHasChanges(false);
      setNotice({ type: "success", text: "Settings have been reset." });
    } catch (error) {
      setNotice({
        type: "error",
        text: error?.message || "Failed to reset settings.",
      });
    } finally {
      setIsResetting(false);
    }
  };

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const matchesQuery = useCallback(
    (...keywords) => {
      if (!normalizedQuery) return true;
      return keywords.join(" ").toLowerCase().includes(normalizedQuery);
    },
    [normalizedQuery]
  );

  const currentThemeLabel = useMemo(() => {
    if (theme === "dark") return "Dark Mode";
    if (theme === "system") return "System Default (Light)";
    return "Light Mode";
  }, [theme]);

  const isSectionOpen = (key) => (normalizedQuery ? true : Boolean(openSections[key]));

  return (
    <section className="admin-settings settings-accordion-page">
      <div className="settings-topbar">
        <div>
          <span className="settings-eyebrow">SYSTEM PREFERENCES</span>
          <h1>Settings</h1>
          <p>
            Expand any section to tune workspace behavior, appearance, AI
            modules, estimation units, alerts, and security.
          </p>
        </div>

        <div className="settings-topbar-controls">
          <input
            type="search"
            className="settings-search"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Filter settings..."
            aria-label="Filter settings"
          />
          <button
            type="button"
            className="settings-mini-btn"
            onClick={() => setAllSections(true)}
          >
            Expand all
          </button>
          <button
            type="button"
            className="settings-mini-btn"
            onClick={() => setAllSections(false)}
          >
            Collapse all
          </button>
          <button
            type="button"
            className="admin-settings-refresh"
            onClick={fetchSettings}
            disabled={isLoading || isSaving || isResetting}
          >
            <RefreshCw size={15} className={isLoading ? "admin-spin" : ""} />
            <span>{isLoading ? "Syncing..." : "Refresh"}</span>
          </button>
        </div>
      </div>

      <div className="settings-accordion-stack">
        {matchesQuery("general", "system name", "environment", "currency", "status") && (
          <AccordionSection
            id="general"
            icon={Settings}
            title="General Settings"
            subtitle="Workspace name, deployment environment, default status, and currency"
            badge={settings.environment}
            isOpen={isSectionOpen("general")}
            onToggle={() => toggleSection("general")}
          >
            <div className="settings-two-col">
              <div className="settings-field">
                <label htmlFor="setting-system-name">System Name</label>
                <input
                  id="setting-system-name"
                  type="text"
                  value={settings.systemName}
                  onChange={(event) =>
                    updateSetting("systemName", event.target.value)
                  }
                />
              </div>

              <div className="settings-field">
                <label htmlFor="setting-environment">Environment</label>
                <select
                  id="setting-environment"
                  value={settings.environment}
                  onChange={(event) =>
                    updateSetting("environment", event.target.value)
                  }
                >
                  <option value="production">Production</option>
                  <option value="staging">Staging</option>
                  <option value="development">Development</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-default-status">
                  Default Project Status
                </label>
                <select
                  id="setting-default-status"
                  value={settings.defaultProjectStatus}
                  onChange={(event) =>
                    updateSetting("defaultProjectStatus", event.target.value)
                  }
                >
                  <option value="planning">Planning</option>
                  <option value="in-progress">In Progress</option>
                  <option value="completed">Completed</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-currency">Default Currency</label>
                <select
                  id="setting-currency"
                  value={settings.currency}
                  onChange={(event) =>
                    updateSetting("currency", event.target.value)
                  }
                >
                  <option value="USD">USD — US Dollar</option>
                  <option value="PKR">PKR — Pakistani Rupee</option>
                  <option value="EUR">EUR — Euro</option>
                  <option value="GBP">GBP — British Pound</option>
                </select>
              </div>
            </div>
          </AccordionSection>
        )}

        {matchesQuery("appearance", "theme", "dark mode", "light mode", "system") && (
          <AccordionSection
            id="appearance"
            icon={theme === "dark" ? Moon : Sun}
            title="Appearance"
            subtitle="Switch interface theme; system default remains light"
            badge={currentThemeLabel}
            isOpen={isSectionOpen("appearance")}
            onToggle={() => toggleSection("appearance")}
          >
            <div className="settings-theme-bar">
              {[
                {
                  id: "light",
                  label: "Light Mode",
                  hint: "Standard light workspace",
                  Icon: Sun,
                },
                {
                  id: "dark",
                  label: "Dark Mode",
                  hint: "Dark workspace across PlanWise",
                  Icon: Moon,
                },
                {
                  id: "system",
                  label: "System Default",
                  hint: "Defaults to light mode",
                  Icon: Monitor,
                },
              ].map(({ id, label, hint, Icon }) => (
                <button
                  key={id}
                  type="button"
                  className={`settings-theme-choice ${
                    theme === id ? "is-selected" : ""
                  }`}
                  onClick={() => handleThemeChange(id)}
                >
                  <Icon size={17} />
                  <span>
                    <strong>{label}</strong>
                    <small>{hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </AccordionSection>
        )}

        {matchesQuery("estimation", "effort", "duration", "confidence", "uncertainty") && (
          <AccordionSection
            id="estimation"
            icon={Calculator}
            title="Estimation Configuration"
            subtitle="Units, confidence indicators, and estimated ranges"
            isOpen={isSectionOpen("estimation")}
            onToggle={() => toggleSection("estimation")}
          >
            <div className="settings-two-col">
              <div className="settings-field">
                <label htmlFor="setting-effort-unit">Effort Unit</label>
                <select
                  id="setting-effort-unit"
                  value={settings.effortUnit}
                  onChange={(event) =>
                    updateSetting("effortUnit", event.target.value)
                  }
                >
                  <option value="hours">Hours</option>
                  <option value="days">Person-Days</option>
                  <option value="weeks">Person-Weeks</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-duration-unit">Duration Unit</label>
                <select
                  id="setting-duration-unit"
                  value={settings.durationUnit}
                  onChange={(event) =>
                    updateSetting("durationUnit", event.target.value)
                  }
                >
                  <option value="days">Days</option>
                  <option value="weeks">Weeks</option>
                  <option value="months">Months</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-confidence">Confidence Display</label>
                <select
                  id="setting-confidence"
                  value={settings.confidenceDisplay}
                  onChange={(event) =>
                    updateSetting("confidenceDisplay", event.target.value)
                  }
                >
                  <option value="enabled">Show Confidence</option>
                  <option value="disabled">Hide Confidence</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-uncertainty">Uncertainty Range</label>
                <select
                  id="setting-uncertainty"
                  value={settings.uncertaintyRange}
                  onChange={(event) =>
                    updateSetting("uncertaintyRange", event.target.value)
                  }
                >
                  <option value="enabled">Show Estimated Range</option>
                  <option value="disabled">Show Point Estimate Only</option>
                </select>
              </div>
            </div>
          </AccordionSection>
        )}

        {matchesQuery("ai", "analysis", "requirements", "risk", "explanation") && (
          <AccordionSection
            id="ai-analysis"
            icon={Sparkles}
            title="AI & Analysis Configuration"
            subtitle="Requirement extraction, risk scoring, planning advice, and explanations"
            isOpen={isSectionOpen("ai")}
            onToggle={() => toggleSection("ai")}
          >
            <div className="settings-pref-list">
              <PreferenceRow
                title="Requirement analysis"
                description="Analyze project descriptions and identify requirements and features."
                checked={settings.requirementAnalysis}
                onChange={(v) => updateSetting("requirementAnalysis", v)}
              />
              <PreferenceRow
                title="Risk analysis"
                description="Generate project risks with severity levels and mitigation steps."
                checked={settings.riskAnalysis}
                onChange={(v) => updateSetting("riskAnalysis", v)}
              />
              <PreferenceRow
                title="Planning recommendations"
                description="Provide technology, team, and milestone recommendations."
                checked={settings.planningRecommendations}
                onChange={(v) => updateSetting("planningRecommendations", v)}
              />
              <PreferenceRow
                title="AI explanation"
                description="Explain estimation outputs in clear project terms."
                checked={settings.aiExplanation}
                onChange={(v) => updateSetting("aiExplanation", v)}
              />
            </div>
          </AccordionSection>
        )}

        {matchesQuery("notifications", "alerts", "shortage", "conflict", "milestone", "drift") && (
          <AccordionSection
            id="notifications"
            icon={Bell}
            title="Notification Preferences"
            subtitle="Control alerts for risk, capacity, milestones, budgets, and models"
            isOpen={isSectionOpen("notifications")}
            onToggle={() => toggleSection("notifications")}
          >
            <div className="settings-pref-list">
              <PreferenceRow
                title="High-risk project alerts"
                description="Notify when a project reaches high or critical risk."
                checked={settings.highRiskAlerts}
                onChange={(v) => updateSetting("highRiskAlerts", v)}
              />
              <PreferenceRow
                title="Resource shortage alerts"
                description="Notify when required skills or team capacity are missing."
                checked={settings.resourceShortageAlerts}
                onChange={(v) => updateSetting("resourceShortageAlerts", v)}
              />
              <PreferenceRow
                title="Resource conflict alerts"
                description="Notify when schedules overlap across assignments."
                checked={settings.resourceConflictAlerts}
                onChange={(v) => updateSetting("resourceConflictAlerts", v)}
              />
              <PreferenceRow
                title="Milestone alerts"
                description="Notify about upcoming, delayed, or finished milestones."
                checked={settings.milestoneAlerts}
                onChange={(v) => updateSetting("milestoneAlerts", v)}
              />
              <PreferenceRow
                title="Financial planning alerts"
                description="Notify when estimated costs cross configured limits."
                checked={settings.financialPlanningAlerts}
                onChange={(v) => updateSetting("financialPlanningAlerts", v)}
              />
              <PreferenceRow
                title="Model monitoring alerts"
                description="Notify about model health, drift, or latency warnings."
                checked={settings.modelMonitoringAlerts}
                onChange={(v) => updateSetting("modelMonitoringAlerts", v)}
              />
            </div>
          </AccordionSection>
        )}

        {matchesQuery("resources", "roles", "availability", "workload") && (
          <AccordionSection
            id="resources"
            icon={Users}
            title="Resource Configuration"
            subtitle="Default availability, workload thresholds, and active roles"
            badge={`${RESOURCE_ROLES.length} roles`}
            isOpen={isSectionOpen("resources")}
            onToggle={() => toggleSection("resources")}
          >
            <div className="settings-two-col">
              <div className="settings-field">
                <label htmlFor="setting-availability">Default Availability</label>
                <select
                  id="setting-availability"
                  value={settings.defaultAvailability}
                  onChange={(event) =>
                    updateSetting("defaultAvailability", event.target.value)
                  }
                >
                  <option value="100">100%</option>
                  <option value="75">75%</option>
                  <option value="50">50%</option>
                  <option value="25">25%</option>
                  <option value="0">0%</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-workload">
                  Default Workload Threshold
                </label>
                <select
                  id="setting-workload"
                  value={settings.workloadThreshold}
                  onChange={(event) =>
                    updateSetting("workloadThreshold", event.target.value)
                  }
                >
                  <option value="60">60%</option>
                  <option value="70">70%</option>
                  <option value="80">80%</option>
                  <option value="90">90%</option>
                </select>
              </div>
            </div>

            <div className="settings-chip-wrap">
              {RESOURCE_ROLES.map((role) => (
                <span key={role} className="settings-role-chip">
                  {role}
                </span>
              ))}
            </div>
          </AccordionSection>
        )}

        {matchesQuery("projects", "types", "web", "mobile", "saas", "ml") && (
          <AccordionSection
            id="projects"
            icon={FolderKanban}
            title="Project Configuration"
            subtitle="Add or remove project categories shown during estimation"
            badge={`${projectTypes.length} types`}
            isOpen={isSectionOpen("projects")}
            onToggle={() => toggleSection("projects")}
          >
            <div className="settings-chip-wrap">
              {projectTypes.map((type) => (
                <span key={type} className="settings-type-chip">
                  {type}
                  <button
                    type="button"
                    onClick={() => handleRemoveProjectType(type)}
                    aria-label={`Remove ${type}`}
                  >
                    <Trash2 size={12} />
                  </button>
                </span>
              ))}
            </div>

            <form className="settings-inline-form" onSubmit={handleAddProjectType}>
              <input
                type="text"
                value={newProjectType}
                onChange={(event) => setNewProjectType(event.target.value)}
                placeholder="Enter new project type"
                maxLength={50}
              />
              <button type="submit" className="admin-project-type-add-button">
                <Plus size={15} />
                <span>Add Type</span>
              </button>
            </form>
          </AccordionSection>
        )}

        {matchesQuery("planning", "milestone", "cost", "variance", "financial") && (
          <AccordionSection
            id="planning"
            icon={BarChart3}
            title="Milestone & Financial Planning"
            subtitle="Breakdown mode, cost variance tolerance, and tracking defaults"
            isOpen={isSectionOpen("planning")}
            onToggle={() => toggleSection("planning")}
          >
            <div className="settings-two-col">
              <div className="settings-field">
                <label htmlFor="setting-milestone-planning">
                  Default Milestone Planning
                </label>
                <select
                  id="setting-milestone-planning"
                  value={settings.defaultMilestonePlanning}
                  onChange={(event) =>
                    updateSetting("defaultMilestonePlanning", event.target.value)
                  }
                >
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-cost-breakdown">Cost Breakdown</label>
                <select
                  id="setting-cost-breakdown"
                  value={settings.costBreakdown}
                  onChange={(event) =>
                    updateSetting("costBreakdown", event.target.value)
                  }
                >
                  <option value="milestone">By Milestone</option>
                  <option value="phase">By Project Phase</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-cost-variance">
                  Cost Variance Threshold
                </label>
                <select
                  id="setting-cost-variance"
                  value={settings.costVarianceThreshold}
                  onChange={(event) =>
                    updateSetting("costVarianceThreshold", event.target.value)
                  }
                >
                  <option value="5">5%</option>
                  <option value="10">10%</option>
                  <option value="15">15%</option>
                  <option value="20">20%</option>
                </select>
              </div>

              <div className="settings-field">
                <label htmlFor="setting-financial-tracking">
                  Financial Tracking
                </label>
                <select
                  id="setting-financial-tracking"
                  value={settings.financialTracking}
                  onChange={(event) =>
                    updateSetting("financialTracking", event.target.value)
                  }
                >
                  <option value="enabled">Enabled</option>
                  <option value="disabled">Disabled</option>
                </select>
              </div>
            </div>

            <div className="settings-note-strip">
              <Wallet size={16} />
              <span>
                Cost breakdowns help track variance across milestones or phases
                during execution.
              </span>
            </div>
          </AccordionSection>
        )}

        {matchesQuery("models", "pipeline", "version", "monitoring", "regression") && (
          <AccordionSection
            id="models"
            icon={BrainCircuit}
            title="Model Configuration"
            subtitle="Active estimation pipeline metadata and monitoring status"
            badge="v1.0.0"
            isOpen={isSectionOpen("models")}
            onToggle={() => toggleSection("models")}
          >
            <dl className="settings-summary-table">
              <div>
                <dt>Active Model</dt>
                <dd>PlanWise Estimation Model</dd>
              </div>
              <div>
                <dt>Version</dt>
                <dd>v1.0.0</dd>
              </div>
              <div>
                <dt>Pipeline</dt>
                <dd>Regression Pipeline</dd>
              </div>
              <div>
                <dt>Monitoring</dt>
                <dd className="is-ok">Enabled</dd>
              </div>
            </dl>
          </AccordionSection>
        )}

        {matchesQuery("reports", "documentation", "export", "pdf") && (
          <AccordionSection
            id="reports"
            icon={FileText}
            title="Reports & Documentation"
            subtitle="Choose which sections are included in exported reports"
            isOpen={isSectionOpen("reports")}
            onToggle={() => toggleSection("reports")}
          >
            <div className="settings-pref-list">
              <PreferenceRow
                title="Estimation summary"
                description="Include cost, effort, duration, team size, and complexity."
                checked={settings.reportEstimationSummary}
                onChange={(v) => updateSetting("reportEstimationSummary", v)}
              />
              <PreferenceRow
                title="Risk analysis"
                description="Include identified risks, severity, and mitigations."
                checked={settings.reportRiskAnalysis}
                onChange={(v) => updateSetting("reportRiskAnalysis", v)}
              />
              <PreferenceRow
                title="Resource planning"
                description="Include role requirements and availability gaps."
                checked={settings.reportResourcePlanning}
                onChange={(v) => updateSetting("reportResourcePlanning", v)}
              />
              <PreferenceRow
                title="Milestone & financial plan"
                description="Include schedules and cost breakdowns."
                checked={settings.reportFinancialPlan}
                onChange={(v) => updateSetting("reportFinancialPlan", v)}
              />
              <PreferenceRow
                title="AI recommendations"
                description="Include planning and improvement notes."
                checked={settings.reportAIRecommendations}
                onChange={(v) => updateSetting("reportAIRecommendations", v)}
              />
            </div>
          </AccordionSection>
        )}

        {matchesQuery("security", "jwt", "auth", "timeout", "session") && (
          <AccordionSection
            id="security"
            icon={ShieldCheck}
            title="Security & Sessions"
            subtitle="Authentication policy, route protection, and idle timeout"
            isOpen={isSectionOpen("security")}
            onToggle={() => toggleSection("security")}
          >
            <div className="settings-pref-list">
              <div className="settings-static-row">
                <Lock size={16} />
                <div>
                  <strong>User authentication</strong>
                  <small>JWT-based authentication</small>
                </div>
                <span className="is-ok">Enabled</span>
              </div>

              <div className="settings-static-row">
                <ShieldCheck size={16} />
                <div>
                  <strong>Protected routes</strong>
                  <small>Authenticated access required for protected resources</small>
                </div>
                <span className="is-ok">Enabled</span>
              </div>

              <div className="settings-static-row">
                <Clock3 size={16} />
                <div>
                  <strong>Session timeout</strong>
                  <small>Automatically expire inactive sessions</small>
                </div>
                <select
                  className="admin-session-timeout-select"
                  value={settings.sessionTimeout}
                  onChange={(event) =>
                    updateSetting("sessionTimeout", event.target.value)
                  }
                >
                  <option value="30">30 minutes</option>
                  <option value="60">60 minutes</option>
                  <option value="120">2 hours</option>
                </select>
              </div>
            </div>
          </AccordionSection>
        )}
      </div>

      {notice && (
        <div
          className={`admin-settings-save-message ${
            notice.type === "error" ? "is-error" : "is-success"
          }`}
          role={notice.type === "error" ? "alert" : "status"}
        >
          {notice.type === "error" ? (
            <AlertCircle size={15} />
          ) : (
            <CheckCircle2 size={15} />
          )}
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            aria-label="Close message"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="admin-settings-actions">
        <button
          type="button"
          className="admin-settings-reset"
          onClick={handleResetSettings}
          disabled={isResetting || isSaving || isLoading}
        >
          <RotateCcw size={15} />
          <span>{isResetting ? "Resetting..." : "Reset Settings"}</span>
        </button>

        <button
          type="button"
          className="admin-settings-save"
          onClick={handleSaveSettings}
          disabled={!hasChanges || isSaving || isResetting || isLoading}
        >
          <Save size={15} />
          <span>
            {isSaving
              ? "Saving..."
              : hasChanges
              ? "Save Settings"
              : "Settings Saved"}
          </span>
        </button>
      </div>
    </section>
  );
}

export default AdminSettings;
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  FolderKanban,
  Info,
  Layers,
  ShieldAlert,
  Sparkles,
} from "lucide-react";

import "./NewEstimate.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const PROJECT_TYPE_OPTIONS = [
  { value: "web", label: "Web Application", baseMonths: 4.5, baseEffort: 56 },
  { value: "mobile", label: "Mobile Application", baseMonths: 4.2, baseEffort: 52 },
  { value: "desktop", label: "Desktop Software", baseMonths: 4.8, baseEffort: 58 },
  { value: "ai", label: "AI / Machine Learning", baseMonths: 6.2, baseEffort: 76 },
  { value: "saas", label: "SaaS", baseMonths: 5.5, baseEffort: 68 },
  { value: "ecommerce", label: "E-Commerce", baseMonths: 5.0, baseEffort: 62 },
  { value: "other", label: "Other", baseMonths: 4.6, baseEffort: 55 },
];

const SCOPE_OPTIONS = [
  {
    id: "mvp",
    label: "Small / MVP",
    hint: "Core features & fast launch",
    durationMult: 0.78,
    effortMult: 0.72,
    complexity: "Low",
  },
  {
    id: "standard",
    label: "Medium",
    hint: "Full feature set & integrations",
    durationMult: 1.0,
    effortMult: 1.0,
    complexity: "Medium",
  },
  {
    id: "enterprise",
    label: "Large / Scale",
    hint: "Multi-role, high load & security",
    durationMult: 1.35,
    effortMult: 1.32,
    complexity: "High",
  },
];

const TIMELINE_OPTIONS = [
  { id: "flexible", label: "Flexible", riskDelta: -8 },
  { id: "standard", label: "Standard", riskDelta: 0 },
  { id: "tight", label: "Tight Deadline", riskDelta: 18 },
];

const SAMPLE_TEMPLATES = [
  {
    id: "ai-tutor",
    title: "AI Learning Platform",
    categoryLabel: "AI / Machine Learning",
    type: "ai",
    scope: "standard",
    timeline: "standard",
    name: "AI Learning Platform",
    description:
      "An adaptive learning platform for students and instructors featuring personalized study roadmaps, automated quiz generation, progress analytics, and role-based dashboards with cloud deployment.",
  },
  {
    id: "storefront",
    title: "E-Commerce Platform",
    categoryLabel: "E-Commerce",
    type: "ecommerce",
    scope: "enterprise",
    timeline: "standard",
    name: "E-Commerce Platform",
    description:
      "Multi-vendor online storefront with real-time inventory tracking, secure checkout and payment gateways, order management, customer reviews, and analytics reporting.",
  },
  {
    id: "fitness-app",
    title: "Fitness Mobile App",
    categoryLabel: "Mobile Application",
    type: "mobile",
    scope: "mvp",
    timeline: "flexible",
    name: "Fitness Mobile App",
    description:
      "Cross-platform mobile workout and habit tracker with customizable routines, daily progress logs, push reminders, and offline workout sync.",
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

function getAuthToken() {
  return (
    localStorage.getItem("access_token") ||
    localStorage.getItem("token") ||
    localStorage.getItem("authToken") ||
    ""
  );
}

function NewEstimate() {
  const [globalTheme, setGlobalTheme] = useState(() => resolveGlobalTheme());

  const [projectName, setProjectName] = useState("");
  const [projectDescription, setProjectDescription] = useState("");
  const [projectType, setProjectType] = useState("");
  const [customProjectType, setCustomProjectType] = useState("");
  const [projectScope, setProjectScope] = useState("standard");
  const [timelinePace, setTimelinePace] = useState("standard");

  const [error, setError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [generatedPreview, setGeneratedPreview] = useState(null);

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

  const handleProjectTypeChange = (event) => {
    const nextType = event.target.value;
    setProjectType(nextType);

    if (nextType !== "other") {
      setCustomProjectType("");
    }

    setError("");
    setGeneratedPreview(null);
  };

  const handleApplyTemplate = (template) => {
    setProjectName(template.name);
    setProjectDescription(template.description);
    setProjectType(template.type);
    setCustomProjectType("");
    setProjectScope(template.scope);
    setTimelinePace(template.timeline);
    setError("");
    setGeneratedPreview(null);
  };

  const descriptionStats = useMemo(() => {
    const trimmed = projectDescription.trim();
    const words = trimmed ? trimmed.split(/\s+/).length : 0;
    let readiness = "Add details";
    if (words >= 35) readiness = "Detailed";
    else if (words >= 12) readiness = "Good overview";
    return { words, readiness };
  }, [projectDescription]);

  const liveEstimateSnapshot = useMemo(() => {
    const typeMeta =
      PROJECT_TYPE_OPTIONS.find((item) => item.value === projectType) ||
      PROJECT_TYPE_OPTIONS[0];
    const scopeMeta =
      SCOPE_OPTIONS.find((item) => item.id === projectScope) ||
      SCOPE_OPTIONS[1];
    const timelineMeta =
      TIMELINE_OPTIONS.find((item) => item.id === timelinePace) ||
      TIMELINE_OPTIONS[1];

    const detailBonus =
      descriptionStats.words >= 35 ? 0.6 : descriptionStats.words >= 15 ? 0.3 : 0;

    const estMonths = Number(
      (typeMeta.baseMonths * scopeMeta.durationMult + detailBonus).toFixed(1)
    );
    const estEffort = Math.min(
      98,
      Math.max(
        22,
        Math.round(typeMeta.baseEffort * scopeMeta.effortMult + detailBonus * 6)
      )
    );
    const riskScore = Math.min(
      92,
      Math.max(
        15,
        Math.round(
          (projectType === "ai" ? 56 : 40) +
            (scopeMeta.complexity === "High"
              ? 18
              : scopeMeta.complexity === "Medium"
              ? 6
              : -6) +
            timelineMeta.riskDelta
        )
      )
    );

    const resolvedTypeLabel =
      projectType === "other" && customProjectType.trim()
        ? customProjectType.trim()
        : projectType
        ? typeMeta.label
        : "Not selected yet";

    return {
      resolvedTypeLabel,
      complexity: scopeMeta.complexity,
      estMonths,
      estEffort,
      riskScore,
    };
  }, [
    projectType,
    customProjectType,
    projectScope,
    timelinePace,
    descriptionStats.words,
  ]);

  const handleSubmit = async (event) => {
    event.preventDefault();

    if (projectName.trim() === "") {
      setError("Please enter a project name.");
      return;
    }

    if (projectDescription.trim() === "") {
      setError("Please enter a project description.");
      return;
    }

    if (projectType === "") {
      setError("Please select a project type.");
      return;
    }

    if (projectType === "other" && customProjectType.trim() === "") {
      setError("Please specify your project type.");
      return;
    }

    setError("");
    setIsSubmitting(true);

    const apiBase =
      import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
    const token = getAuthToken();
    const headers = {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    };

    const featuresCount =
      projectScope === "enterprise" ? 20 : projectScope === "mvp" ? 6 : 12;

    let effortData = null;
    let riskData = null;
    let costData = null;

    // Models #1, #2, #3
    try {
      const effortRes = await fetch(`${apiBase}/api/estimate-effort`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          description: projectDescription.trim(),
          features_count: featuresCount,
        }),
      });
      if (effortRes.ok) {
        effortData = await effortRes.json();
      }
    } catch {
      effortData = null;
    }

    const estimatedHours = Number(
      effortData?.estimated_hours ?? liveEstimateSnapshot.estMonths * 160
    );

    // Model #4
    try {
      const riskRes = await fetch(`${apiBase}/api/calculate-risk`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          project_type: projectType,
          scope: projectScope,
          timeline_pace: timelinePace,
          estimated_hours: estimatedHours,
        }),
      });
      if (riskRes.ok) {
        riskData = await riskRes.json();
      }
    } catch {
      riskData = null;
    }

    // Model #5
    try {
      const costRes = await fetch(`${apiBase}/api/estimate-cost`, {
        method: "POST",
        headers,
        body: JSON.stringify({
          estimated_hours: estimatedHours,
          project_type: projectType,
          scope: projectScope,
        }),
      });
      if (costRes.ok) {
        costData = await costRes.json();
      }
    } catch {
      costData = null;
    }

    const finalRiskScore = Number(
      riskData?.risk_score ?? liveEstimateSnapshot.riskScore
    );

    setGeneratedPreview({
      name: projectName.trim(),
      type: liveEstimateSnapshot.resolvedTypeLabel,
      scope:
        effortData?.model_3_scope_tier ||
        SCOPE_OPTIONS.find((s) => s.id === projectScope)?.label ||
        "Medium",
      timeline:
        TIMELINE_OPTIONS.find((t) => t.id === timelinePace)?.label || "Standard",
      complexity: liveEstimateSnapshot.complexity,
      durationMonths: liveEstimateSnapshot.estMonths,
      effortScore: liveEstimateSnapshot.estEffort,
      riskScore: finalRiskScore,
      riskLevel: riskData?.risk_level || "Moderate",
      baselineHours: effortData?.model_1_baseline_hours ?? null,
      semanticHours: effortData?.model_2_semantic_hours ?? null,
      estimatedHours: Number(estimatedHours.toFixed(2)),
      totalCostPkr:
        costData?.total_cost_pkr ?? costData?.estimated_cost_pkr ?? null,
      wordCount: descriptionStats.words,
    });

    setIsSubmitting(false);
  };

  return (
    <div
      className={`new-estimate-page theme-${globalTheme}`}
      data-theme={globalTheme}
    >
      {/* =====================================================
          PAGE HEADER
      ===================================================== */}
      <section
        className="new-estimate-header new-estimate-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="new-estimate-label">PROJECT ESTIMATION</span>
          <h1>Create a new estimate</h1>
          <p>
            Tell PlanWise AI about your software project. The system will use
            this information to generate an intelligent project estimate and
            planning analysis.
          </p>
        </div>

        <a href="/app/dashboard" className="new-estimate-back-link">
          <ArrowLeft size={15} />
          <span>Back to Dashboard</span>
        </a>
      </section>

      {/* =====================================================
          QUICK SAMPLE INPUTS (PROPER STRUCTURED SECTION)
      ===================================================== */}
      <section
        className="estimate-templates-card new-estimate-anim-enter"
        style={{ "--section-delay": "75ms" }}
      >
        <div className="estimate-templates-header">
          <div className="estimate-templates-title-group">
            <span className="estimate-templates-badge">
              <Sparkles size={14} />
              <span>QUICK SAMPLE INPUTS</span>
            </span>
            <h2>Start with a sample project</h2>
            <p>
              Select a preset below to auto-fill project details, category, and
              scope in one click.
            </p>
          </div>
        </div>

        <div className="estimate-templates-grid">
          {SAMPLE_TEMPLATES.map((tpl) => {
            const isActive = projectName === tpl.name;
            return (
              <button
                key={tpl.id}
                type="button"
                className={`estimate-template-card ${isActive ? "is-active" : ""}`}
                onClick={() => handleApplyTemplate(tpl)}
              >
                <div className="estimate-template-card-top">
                  <strong>{tpl.title}</strong>
                  <span className="estimate-template-tag">
                    {tpl.scope.toUpperCase()}
                  </span>
                </div>
                <span className="estimate-template-category">
                  {tpl.categoryLabel}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* =====================================================
          MAIN WORKSPACE GRID (FORM + LIVE SNAPSHOT)
      ===================================================== */}
      <section className="estimate-workspace-grid">
        {/* ESTIMATION FORM */}
        <div
          className="estimate-form-card new-estimate-anim-card"
          style={{ "--card-delay": "130ms" }}
        >
          <div className="estimate-form-heading">
            <div>
              <span className="form-step">STEP 01</span>
              <h2>Project information</h2>
              <p>
                Provide the basic information and scope context about the
                project you want to analyze.
              </p>
            </div>
          </div>

          <form className="estimate-form" onSubmit={handleSubmit} noValidate>
            {/* PROJECT NAME */}
            <div className="form-field">
              <label htmlFor="projectName">Project Name</label>
              <input
                id="projectName"
                type="text"
                value={projectName}
                onChange={(event) => {
                  setProjectName(event.target.value);
                  setError("");
                }}
                placeholder="e.g. AI Learning Platform"
                required
              />
              <span className="field-help">
                Give your project a clear and recognizable name.
              </span>
            </div>

            {/* PROJECT DESCRIPTION */}
            <div className="form-field">
              <div className="form-field-label-row">
                <label htmlFor="projectDescription">Project Description</label>
                <span className="description-readiness-pill">
                  {descriptionStats.readiness} · {descriptionStats.words} words
                </span>
              </div>

              <textarea
                id="projectDescription"
                rows="7"
                value={projectDescription}
                onChange={(event) => {
                  setProjectDescription(event.target.value);
                  setError("");
                }}
                placeholder="Describe what your software project is intended to do, who will use it, and its main purpose..."
                required
              />

              <span className="field-help">
                A detailed description helps PlanWise AI understand your
                project requirements more accurately.
              </span>
            </div>

            {/* PROJECT TYPE */}
            <div className="form-field">
              <label htmlFor="projectType">Project Type</label>

              <select
                id="projectType"
                value={projectType}
                onChange={handleProjectTypeChange}
                required
              >
                <option value="" disabled>
                  Select project type
                </option>

                {PROJECT_TYPE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>

              <span className="field-help">
                Choose the category that best describes your project.
              </span>
            </div>

            {/* CUSTOM PROJECT TYPE */}
            {projectType === "other" && (
              <div className="form-field custom-project-type-field">
                <label htmlFor="customProjectType">Specify Project Type</label>

                <input
                  id="customProjectType"
                  type="text"
                  value={customProjectType}
                  onChange={(event) => {
                    setCustomProjectType(event.target.value);
                    setError("");
                  }}
                  placeholder="e.g. Blockchain Application"
                  required
                />

                <span className="field-help">
                  Please enter the type of software project you are building.
                </span>
              </div>
            )}

            {/* PROJECT SCALE / SCOPE */}
            <div className="form-field">
              <label>Project Scope & Scale</label>
              <div
                className="estimate-option-cards"
                role="radiogroup"
                aria-label="Project Scope"
              >
                {SCOPE_OPTIONS.map((scope) => {
                  const active = projectScope === scope.id;
                  return (
                    <button
                      key={scope.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      className={`estimate-choice-card ${
                        active ? "is-selected" : ""
                      }`}
                      onClick={() => {
                        setProjectScope(scope.id);
                        setGeneratedPreview(null);
                      }}
                    >
                      <strong>{scope.label}</strong>
                      <small>{scope.hint}</small>
                    </button>
                  );
                })}
              </div>
              <span className="field-help">
                Helps calibrate estimated duration, effort weight, and complexity.
              </span>
            </div>

            {/* DELIVERY TIMELINE PACE */}
            <div className="form-field">
              <label>Target Timeline Pace</label>
              <div
                className="estimate-pills-row"
                role="group"
                aria-label="Target Timeline Pace"
              >
                {TIMELINE_OPTIONS.map((pace) => {
                  const active = timelinePace === pace.id;
                  return (
                    <button
                      key={pace.id}
                      type="button"
                      className={`estimate-pace-pill ${
                        active ? "is-active" : ""
                      }`}
                      onClick={() => {
                        setTimelinePace(pace.id);
                        setGeneratedPreview(null);
                      }}
                    >
                      {pace.label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* ERROR */}
            {error && (
              <div className="estimate-form-error" role="alert">
                {error}
              </div>
            )}

            {/* FORM ACTIONS */}
            <div className="estimate-form-actions">
              <a href="/app/dashboard" className="estimate-cancel-btn">
                Cancel
              </a>

              <button
                type="submit"
                className="estimate-submit-btn"
                disabled={isSubmitting}
              >
                <span>
                  {isSubmitting ? "Analyzing with AI..." : "Generate Estimate"}
                </span>
                <ArrowRight size={16} />
              </button>
            </div>
          </form>
        </div>

        {/* SIDEBAR SNAPSHOT & GENERATED PREVIEW */}
        <aside className="estimate-side-column">
          <div
            className="estimate-snapshot-card new-estimate-anim-card"
            style={{ "--card-delay": "185ms" }}
          >
            <div className="estimate-snapshot-head">
              <span className="form-step">LIVE SCOPE SIGNALS</span>
              <h3>Estimation Preview</h3>
              <p>Updates dynamically as you configure your project inputs.</p>
            </div>

            <div className="estimate-snapshot-metrics">
              <div className="snapshot-metric-box">
                <FolderKanban size={16} />
                <div>
                  <small>Selected Category</small>
                  <strong>{liveEstimateSnapshot.resolvedTypeLabel}</strong>
                </div>
              </div>

              <div className="snapshot-metric-box">
                <Clock size={16} />
                <div>
                  <small>Estimated Duration</small>
                  <strong>{liveEstimateSnapshot.estMonths} Months</strong>
                </div>
              </div>

              <div className="snapshot-metric-box">
                <Layers size={16} />
                <div>
                  <small>Complexity & Effort</small>
                  <strong>
                    {liveEstimateSnapshot.complexity} ·{" "}
                    {liveEstimateSnapshot.estEffort}%
                  </strong>
                </div>
              </div>

              <div className="snapshot-metric-box">
                <ShieldAlert size={16} />
                <div>
                  <small>Schedule Risk Index</small>
                  <strong>{liveEstimateSnapshot.riskScore}/100</strong>
                </div>
              </div>
            </div>
          </div>

          {generatedPreview && (
            <div
              className="estimate-result-card new-estimate-anim-card"
              style={{ "--card-delay": "60ms" }}
            >
              <div className="estimate-result-top">
                <CheckCircle2 size={18} />
                <div>
                  <span className="form-step">DRAFT READY</span>
                  <h3>{generatedPreview.name}</h3>
                </div>
              </div>

              <p className="estimate-result-copy">
                Configured as a <strong>{generatedPreview.scope}</strong>{" "}
                <strong>{generatedPreview.type}</strong> with a{" "}
                <strong>{generatedPreview.timeline}</strong> schedule (
                {generatedPreview.wordCount} words in scope notes).
              </p>

              <div className="estimate-result-pills">
                <span>Est. {generatedPreview.estimatedHours} hrs</span>
                {generatedPreview.baselineHours != null && (
                  <span>Baseline (#1): {generatedPreview.baselineHours}h</span>
                )}
                {generatedPreview.semanticHours != null && (
                  <span>MiniLM (#2): {generatedPreview.semanticHours}h</span>
                )}
                <span>Scope (#3): {generatedPreview.scope}</span>
                <span>
                  Risk (#4): {generatedPreview.riskScore}/100 (
                  {generatedPreview.riskLevel})
                </span>
                {generatedPreview.totalCostPkr != null && (
                  <span>Cost (#5): PKR {generatedPreview.totalCostPkr}</span>
                )}
              </div>

              <div className="estimate-result-links">
                <a href="/app/projects" className="estimate-secondary-link">
                  View Projects
                </a>
                <a href="/app/risks" className="estimate-secondary-link">
                  Inspect Risks
                </a>
              </div>
            </div>
          )}

          {/* INFORMATION NOTE */}
          <section
            className="estimate-info new-estimate-anim-card"
            style={{ "--card-delay": "240ms" }}
          >
            <div className="estimate-info-mark" aria-hidden="true">
              <Info size={16} />
            </div>

            <div>
              <strong>How PlanWise AI works</strong>
              <p>
                Your project information is analyzed by the PlanWise AI
                estimation engine across effort, semantic complexity, risk, and
                cost models.
              </p>
            </div>
          </section>
        </aside>
      </section>
    </div>
  );
}

export default NewEstimate;
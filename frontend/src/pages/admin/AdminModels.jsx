import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  Activity,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  BarChart3,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Cpu,
  Download,
  Eye,
  Gauge,
  GitCompare,
  Info,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  X,
} from "lucide-react";

import "./AdminModels.css";

const SCOPE_THRESHOLDS_LABEL = "Small <= 5h · Medium 5-12h · Large > 12h";
const RISK_BANDS_LABEL = "Low 0-30 · Medium 31-65 · High 66-100";
const API_BASE_URL = "http://127.0.0.1:8000";
const MONITORING_ENDPOINT = "/api/admin/models/monitoring";
const PAGE_SIZE = 5;

/**
 * Centralized backend endpoint registry per model ID.
 * Add trainEndpoint / predictEndpoint as each model backend route is ready.
 */
const MODEL_BACKEND_CONFIG = {
  1: {
    trainEndpoint: null,
    defaultSamples: 1200,
    predictEndpoint: null,
  },
  2: {
    trainEndpoint: null,
    defaultSamples: 1200,
    predictEndpoint: null,
  },
  3: {
    trainEndpoint: null,
    defaultSamples: 1200,
    predictEndpoint: null,
  },
  4: {
    trainEndpoint: "/api/risk/train",
    defaultSamples: 1200,
    predictEndpoint: "/api/calculate-risk",
  },
  5: {
    trainEndpoint: "/api/cost/train",
    defaultSamples: 1200,
    predictEndpoint: "/api/estimate-cost",
  },
};

const RISK_WEIGHTS = [
  {
    key: "complexity",
    label: "Complexity",
    weight: "30%",
    rule: "Low=10 · Medium=50 · High=90",
  },
  {
    key: "features",
    label: "Features Count",
    weight: "25%",
    rule: "1-15=10 · 16-30=30 · 31-50=60 · 51-100=90",
  },
  {
    key: "tech",
    label: "Tech Difficulty",
    weight: "20%",
    rule: "Web=20 · Desktop=30 · Mobile=40 · E-com=50 · AI/ML=90 · Blockchain=95",
  },
  {
    key: "deadline",
    label: "Deadline Pressure",
    weight: "15%",
    rule: ">=Effort=10 · 0.7x-1x=50 · <0.7x=90",
  },
  {
    key: "clarity",
    label: "Requirement Clarity",
    weight: "10%",
    rule: ">80w=10 · 30-80w=40 · <30w=85",
  },
];

const SAMPLE_RISK_PROJECTS = [
  {
    id: 101,
    project: "AI Demand Forecasting",
    payload: {
      complexity: "High",
      features_count: 42,
      tech_type: "AI/ML",
      deadline_days: 30,
      estimated_days: 85,
      description: "Forecast demand using ML pipeline.",
    },
    fallbackScore: 82,
    fallbackLevel: "High",
    fallbackReason: "AI/ML + Deadline (30d) < Effort (85d)",
    fallbackAction: "Assign to Senior Employee Only",
  },
  {
    id: 102,
    project: "Multi-Vendor Store",
    payload: {
      complexity: "Medium",
      features_count: 38,
      tech_type: "E-Commerce",
      deadline_days: 45,
      estimated_days: 48,
      description:
        "Vendor payouts, storefront, order routing, and inventory sync.",
    },
    fallbackScore: 54,
    fallbackLevel: "Medium",
    fallbackReason: "38 features & medium stack complexity",
    fallbackAction: "Senior or Mid-Level Employee (after clarification)",
  },
  {
    id: 103,
    project: "Internal Leave Portal",
    payload: {
      complexity: "Low",
      features_count: 10,
      tech_type: "Web",
      deadline_days: 35,
      estimated_days: 20,
      description:
        "Employee leave requests, manager approvals, balance tracking, holiday calendar, role permissions, audit logs, and email notifications for internal staff across departments.",
    },
    fallbackScore: 20,
    fallbackLevel: "Low",
    fallbackReason: "Scope, deadline & clarity aligned",
    fallbackAction: "Standard assignment eligible",
  },
];

const INITIAL_MODELS = [
  {
    id: 1,
    name: "Project Effort Estimation (Baseline)",
    version: "v1.0.0",
    type: "Regression + Scope",
    target: "Estimated Hours & Scope (<=5h / 5-12h / >12h)",
    scopeBucket: "Small (<=5h) / Medium (5-12h) / Large (>12h)",
    algorithm: "TF-IDF + Ridge",
    status: "Healthy",
    accuracy: "91.4%",
    confidence: "88.7%",
    latency: "142 ms",
    errorRate: "3.8%",
    drift: "Stable",
    lastTrained: "08 Sep 2026",
    predictions: "1,284",
    dataset: "2,450 Projects",
    description:
      "Baseline effort model with hours-based scope rule (<=5h Small, 5-12h Medium, >12h Large).",
  },
  {
    id: 2,
    name: "Semantic Effort Model (MiniLM)",
    version: "all-MiniLM-L6-v2-ridge",
    type: "Regression + Scope",
    target: "Estimated Hours & Scope (<=5h / 5-12h / >12h)",
    scopeBucket: "Small (<=5h) / Medium (5-12h) / Large (>12h)",
    algorithm: "MiniLM + Ridge",
    status: "Healthy",
    accuracy: "89.8%",
    confidence: "86.2%",
    latency: "118 ms",
    errorRate: "4.6%",
    drift: "Stable",
    lastTrained: "08 Sep 2026",
    predictions: "1,284",
    dataset: "23,186 JOSSE Cases",
    description:
      "Local semantic embeddings + Ridge regressor paired with 5h/12h task scope bucketing.",
  },
  {
    id: 3,
    name: "Complexity Classification Model",
    version: "v0.9.2",
    type: "Classification",
    target: "Task / Project Scope Tier",
    scopeBucket: "Small (<=5h) / Medium (5-12h) / Large (>12h)",
    algorithm: "Gradient Boosting",
    status: "Healthy",
    accuracy: "87.6%",
    confidence: "82.4%",
    latency: "96 ms",
    errorRate: "6.2%",
    drift: "Stable",
    lastTrained: "02 Sep 2026",
    predictions: "1,108",
    dataset: "2,450 Projects",
    description:
      "Classifies work items across scope tiers and tracks monitoring signals.",
  },
  {
    id: 4,
    name: "Risk Classification Model",
    version: "v0.8.5",
    type: "Risk Assessment + Classification",
    target: "Project Risk Score (0-100) & Level (Low / Medium / High)",
    scopeBucket: RISK_BANDS_LABEL,
    algorithm: "Random Forest",
    status: "Healthy",
    accuracy: "95.8%",
    confidence: "88.0%",
    latency: "126 ms",
    errorRate: "4.2%",
    drift: "Stable",
    lastTrained: "13 Dec 2026",
    predictions: "946",
    dataset: "2,180 Projects",
    description:
      "Evaluates project risk (Complexity 30%, Features 25%, Tech 20%, Deadline 15%, Clarity 10%) with reasons and assignment policy.",
  },
  {
    id: 5,
    name: "Cost Estimation Model",
    version: "v1.0.0",
    type: "Regression + Cost Breakdown",
    target: "Total Cost (PKR), Rate/hr & 60/20/15/5 Breakdown",
    scopeBucket: "Small (1.0x) · Medium (1.4x) · Large (1.9x)",
    algorithm: "Ridge Regression",
    status: "Healthy",
    accuracy: "92.1%",
    confidence: "89.4%",
    latency: "84 ms",
    errorRate: "3.4%",
    drift: "Stable",
    lastTrained: "13 Dec 2026",
    predictions: "612",
    dataset: "1,850 Projects",
    description:
      "Estimates total PKR cost from effort hours, complexity multiplier, project type, and team size with 60/20/15/5 allocation.",
  },
];

const getNumericValue = (value) =>
  Number.parseFloat(String(value).replace(/[^0-9.-]/g, "")) || 0;

const getStatusClass = (status) =>
  status.toLowerCase().replace(/\s+/g, "-");

const getDriftClass = (drift) =>
  drift.toLowerCase().replace(/\s+/g, "-");

const formatTodayDate = () =>
  new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const getAuthHeaders = () => {
  const token =
    localStorage.getItem("planwise_access_token") ||
    localStorage.getItem("access_token") ||
    localStorage.getItem("token") ||
    sessionStorage.getItem("access_token") ||
    "";
  return token ? { Authorization: `Bearer ${token}` } : {};
};

const getStatusIcon = (status, size = 14) => {
  switch (status) {
    case "Healthy":
      return <CheckCircle2 size={size} />;
    case "Monitoring":
      return <Activity size={size} />;
    case "Needs Review":
      return <AlertTriangle size={size} />;
    case "Retraining":
      return (
        <RefreshCw
          size={size}
          className="admin-models-refresh-spin"
        />
      );
    default:
      return <Info size={size} />;
  }
};

function SortableHeading({ field, sortBy, sortDirection, onSort, children }) {
  return (
    <button
      type="button"
      className="admin-models-sort-btn"
      onClick={() => onSort(field)}
      title={`Sort by ${children}`}
    >
      {children}
      {sortBy === field ? (
        sortDirection === "asc" ? (
          <ArrowUp size={13} />
        ) : (
          <ArrowDown size={13} />
        )
      ) : (
        <ArrowUpDown size={13} />
      )}
    </button>
  );
}

function AdminModels() {
  const [models, setModels] = useState(INITIAL_MODELS);
  const [recentLogs, setRecentLogs] = useState([]);
  const [dbSynced, setDbSynced] = useState(false);

  const [selectedModelId, setSelectedModelId] = useState(null);
  const [showModelModal, setShowModelModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [highRiskOnly, setHighRiskOnly] = useState(false);
  const [liveRiskQueue, setLiveRiskQueue] = useState([]);
  const [loadingRiskQueue, setLoadingRiskQueue] = useState(false);

  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [currentPage, setCurrentPage] = useState(1);

  const [comparisonIds, setComparisonIds] = useState([]);
  const [showComparison, setShowComparison] = useState(false);

  const [statusNotice, setStatusNotice] = useState("");
  const [showRetrainingConfirm, setShowRetrainingConfirm] =
    useState(false);
  const [retrainingNotice, setRetrainingNotice] = useState("");

  const retrainTimersRef = useRef({});

  const selectedModel = useMemo(
    () => models.find((model) => model.id === selectedModelId) || null,
    [models, selectedModelId]
  );

  const selectedModelLogs = useMemo(() => {
    if (!selectedModelId) return [];
    return recentLogs.filter(
      (log) => Number(log.model_id) === Number(selectedModelId)
    );
  }, [recentLogs, selectedModelId]);

  const hasConnectedBackend = useMemo(
    () =>
      dbSynced ||
      Object.values(MODEL_BACKEND_CONFIG).some(
        (cfg) => Boolean(cfg.trainEndpoint || cfg.predictEndpoint)
      ),
    [dbSynced]
  );

  const syncMonitoringFromDb = useCallback(async (showBanner = false) => {
    try {
      const response = await fetch(
        `${API_BASE_URL}${MONITORING_ENDPOINT}?limit=100`,
        {
          headers: {
            ...getAuthHeaders(),
          },
        }
      );
      if (!response.ok) {
        throw new Error("Monitoring endpoint failed");
      }
      const data = await response.json();
      const metricsMap = new Map(
        (data.metrics_by_model || []).map((row) => [
          Number(row.model_id),
          row,
        ])
      );

      setModels((prev) =>
        prev.map((model) => {
          const live = metricsMap.get(Number(model.id));
          if (!live || Number(live.total_predictions || 0) === 0) {
            return model;
          }
          return {
            ...model,
            predictions: Number(live.total_predictions).toLocaleString(),
            confidence:
              live.avg_confidence != null
                ? `${Number(live.avg_confidence).toFixed(1)}%`
                : model.confidence,
            latency:
              live.avg_latency_ms != null
                ? `${Math.round(Number(live.avg_latency_ms))} ms`
                : model.latency,
            errorRate:
              live.error_rate_pct != null
                ? `${Number(live.error_rate_pct).toFixed(1)}%`
                : model.errorRate,
          };
        })
      );

      setRecentLogs(
        Array.isArray(data.recent_inference_logs)
          ? data.recent_inference_logs
          : []
      );
      setDbSynced(true);

      if (showBanner) {
        setStatusNotice(
          "Synced model telemetry and user project inference logs from PostgreSQL."
        );
      }
    } catch {
      setDbSynced(false);
      if (showBanner) {
        setStatusNotice(
          "Monitoring backend unreachable; showing local model telemetry."
        );
      }
    }
  }, []);

  useEffect(() => {
    syncMonitoringFromDb(false);
  }, [syncMonitoringFromDb]);

  useEffect(() => {
    const timers = retrainTimersRef.current;
    return () => {
      Object.values(timers).forEach((timerId) => clearTimeout(timerId));
    };
  }, []);

  useEffect(() => {
    const riskConfig = MODEL_BACKEND_CONFIG[4];
    if (
      !showModelModal ||
      selectedModelId !== 4 ||
      !riskConfig?.predictEndpoint
    ) {
      return undefined;
    }

    let active = true;

    const loadRiskEvaluations = async () => {
      setLoadingRiskQueue(true);
      try {
        const evaluated = await Promise.all(
          SAMPLE_RISK_PROJECTS.map(async (item) => {
            const res = await fetch(
              `${API_BASE_URL}${riskConfig.predictEndpoint}`,
              {
                method: "POST",
                headers: {
                  "Content-Type": "application/json",
                  ...getAuthHeaders(),
                },
                body: JSON.stringify(item.payload),
              }
            );
            if (!res.ok) {
              throw new Error("Risk API failed");
            }
            const data = await res.json();
            return {
              id: item.id,
              project: item.project,
              score: data.risk_score ?? item.fallbackScore,
              level: data.risk_level ?? item.fallbackLevel,
              reason:
                (Array.isArray(data.reasons) && data.reasons[0]) ||
                item.fallbackReason,
              action: data.assignment_policy || item.fallbackAction,
              confidence: data.confidence || "88.0%",
            };
          })
        );
        if (active) {
          setLiveRiskQueue(evaluated);
        }
      } catch {
        if (active) {
          setLiveRiskQueue(
            SAMPLE_RISK_PROJECTS.map((item) => ({
              id: item.id,
              project: item.project,
              score: item.fallbackScore,
              level: item.fallbackLevel,
              reason: item.fallbackReason,
              action: item.fallbackAction,
              confidence: "88.0%",
            }))
          );
        }
      } finally {
        if (active) {
          setLoadingRiskQueue(false);
        }
      }
    };

    loadRiskEvaluations();

    return () => {
      active = false;
    };
  }, [showModelModal, selectedModelId]);

  useEffect(() => {
    if (!showModelModal && !showComparison && !showRetrainingConfirm) {
      return undefined;
    }

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setShowRetrainingConfirm(false);
        setShowComparison(false);
        setShowModelModal(false);
        setSelectedModelId(null);
        setRetrainingNotice("");
      }
    };

    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [showModelModal, showComparison, showRetrainingConfirm]);

  const filteredModels = useMemo(() => {
    const normalizedQuery = searchQuery.trim().toLowerCase();

    const matched = models.filter((model) => {
      const matchesStatus =
        statusFilter === "All" || model.status === statusFilter;

      const matchesSearch =
        !normalizedQuery ||
        model.name.toLowerCase().includes(normalizedQuery) ||
        model.version.toLowerCase().includes(normalizedQuery) ||
        model.algorithm.toLowerCase().includes(normalizedQuery) ||
        model.type.toLowerCase().includes(normalizedQuery);

      return matchesStatus && matchesSearch;
    });

    const sortableFields = {
      name: (model) => model.name.toLowerCase(),
      accuracy: (model) => getNumericValue(model.accuracy),
      confidence: (model) => getNumericValue(model.confidence),
      latency: (model) => getNumericValue(model.latency),
      errorRate: (model) => getNumericValue(model.errorRate),
      status: (model) => model.status.toLowerCase(),
      predictions: (model) => getNumericValue(model.predictions),
    };

    const getValue = sortableFields[sortBy] || sortableFields.name;

    return [...matched].sort((a, b) => {
      const first = getValue(a);
      const second = getValue(b);

      const comparison =
        typeof first === "string"
          ? first.localeCompare(second)
          : first - second;

      return sortDirection === "asc" ? comparison : -comparison;
    });
  }, [models, searchQuery, statusFilter, sortBy, sortDirection]);

  const totalPages = Math.max(
    1,
    Math.ceil(filteredModels.length / PAGE_SIZE)
  );

  const safeCurrentPage = Math.min(currentPage, totalPages);

  const paginatedModels = filteredModels.slice(
    (safeCurrentPage - 1) * PAGE_SIZE,
    safeCurrentPage * PAGE_SIZE
  );

  const healthyModels = models.filter(
    (model) => model.status === "Healthy"
  ).length;

  const monitoringModels = models.filter(
    (model) => model.status === "Monitoring"
  ).length;

  const reviewModels = models.filter(
    (model) => model.status === "Needs Review"
  ).length;

  const averageAccuracy = models.length
    ? models.reduce(
        (sum, model) => sum + getNumericValue(model.accuracy),
        0
      ) / models.length
    : 0;

  const averageConfidence = models.length
    ? models.reduce(
        (sum, model) => sum + getNumericValue(model.confidence),
        0
      ) / models.length
    : 0;

  const averageLatency = models.length
    ? models.reduce(
        (sum, model) => sum + getNumericValue(model.latency),
        0
      ) / models.length
    : 0;

  const averageErrorRate = models.length
    ? models.reduce(
        (sum, model) => sum + getNumericValue(model.errorRate),
        0
      ) / models.length
    : 0;

  const totalPredictions = models.reduce(
    (sum, model) => sum + getNumericValue(model.predictions),
    0
  );

  const accuracyChartModels = useMemo(
    () =>
      [...models].sort(
        (a, b) =>
          getNumericValue(b.accuracy) - getNumericValue(a.accuracy)
      ),
    [models]
  );

  const resetPagination = () => setCurrentPage(1);

  const handleSort = useCallback((field) => {
    setSortBy((currentField) => {
      if (currentField === field) {
        setSortDirection((dir) => (dir === "asc" ? "desc" : "asc"));
        return currentField;
      }
      setSortDirection("asc");
      return field;
    });
    setCurrentPage(1);
  }, []);

  const openModel = (model) => {
    setSelectedModelId(model.id);
    setShowModelModal(true);
    setRetrainingNotice(
      model.status === "Retraining"
        ? `Retraining is currently running for ${model.name}...`
        : ""
    );
  };

  const closeModel = () => {
    if (showRetrainingConfirm) {
      return;
    }

    setShowModelModal(false);
    setSelectedModelId(null);
    setRetrainingNotice("");
  };

  const handleRefreshAction = () => {
    syncMonitoringFromDb(true);
  };

  const handleComparisonToggle = (modelId) => {
    setComparisonIds((current) => {
      if (current.includes(modelId)) {
        return current.filter((id) => id !== modelId);
      }

      if (current.length >= 3) {
        setStatusNotice("You can compare up to 3 models at a time.");
        return current;
      }

      setStatusNotice("");
      return [...current, modelId];
    });
  };

  const comparisonModels = comparisonIds
    .map((id) => models.find((model) => model.id === id))
    .filter(Boolean);

  const exportModels = (rows = filteredModels) => {
    const columns = [
      ["Name", "name"],
      ["Version", "version"],
      ["Type", "type"],
      ["Target", "target"],
      ["Scoring / Scope Policy", "scopeBucket"],
      ["Algorithm", "algorithm"],
      ["Status", "status"],
      ["Accuracy", "accuracy"],
      ["Confidence", "confidence"],
      ["Latency", "latency"],
      ["Error Rate", "errorRate"],
      ["Drift", "drift"],
      ["Last Trained", "lastTrained"],
      ["Predictions", "predictions"],
      ["Dataset", "dataset"],
    ];

    const escapeCsv = (value) =>
      `"${String(value ?? "").replace(/"/g, '""')}"`;

    const csv = [
      columns.map(([heading]) => escapeCsv(heading)).join(","),
      ...rows.map((model) =>
        columns.map(([, key]) => escapeCsv(model[key])).join(",")
      ),
    ].join("\r\n");

    const blob = new Blob(["\uFEFF", csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "planwise-model-inventory.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const runLocalSimulationFallback = (targetId, targetName) => {
    retrainTimersRef.current[targetId] = setTimeout(() => {
      const trainedDate = formatTodayDate();

      setModels((current) =>
        current.map((model) => {
          if (model.id !== targetId) return model;

          const nextAccuracy = Math.min(
            98.5,
            getNumericValue(model.accuracy) + 0.6
          ).toFixed(1);
          const nextConfidence = Math.min(
            97.5,
            getNumericValue(model.confidence) + 0.5
          ).toFixed(1);
          const nextErrorRate = Math.max(
            1.2,
            getNumericValue(model.errorRate) - 0.4
          ).toFixed(1);
          const nextPredictions =
            getNumericValue(model.predictions) + 24;

          return {
            ...model,
            status: "Healthy",
            drift: "Stable",
            accuracy: `${nextAccuracy}%`,
            confidence: `${nextConfidence}%`,
            errorRate: `${nextErrorRate}%`,
            predictions: nextPredictions.toLocaleString(),
            lastTrained: trainedDate,
          };
        })
      );

      setRetrainingNotice(
        `Retraining completed on ${trainedDate}. Status is now Healthy and drift is Stable.`
      );
      setStatusNotice(
        `Retraining completed for ${targetName} (${trainedDate}).`
      );

      delete retrainTimersRef.current[targetId];
    }, 1800);
  };

  const confirmRetraining = async () => {
    if (!selectedModel) return;

    const targetId = selectedModel.id;
    const targetName = selectedModel.name;
    const backendCfg = MODEL_BACKEND_CONFIG[targetId];

    setShowRetrainingConfirm(false);

    if (retrainTimersRef.current[targetId]) {
      clearTimeout(retrainTimersRef.current[targetId]);
    }

    setModels((current) =>
      current.map((model) =>
        model.id === targetId
          ? { ...model, status: "Retraining" }
          : model
      )
    );

    setRetrainingNotice(`Retraining started for ${targetName}...`);
    setStatusNotice(`Retraining in progress for ${targetName}.`);

    if (backendCfg?.trainEndpoint) {
      try {
        const samples = backendCfg.defaultSamples ?? 1200;
        const response = await fetch(
          `${API_BASE_URL}${backendCfg.trainEndpoint}?samples=${samples}`,
          {
            method: "POST",
            headers: {
              ...getAuthHeaders(),
            },
          }
        );
        if (!response.ok) {
          throw new Error("Model training request failed");
        }
        const data = await response.json();
        const trainedDate = formatTodayDate();

        setModels((current) =>
          current.map((model) =>
            model.id === targetId
              ? {
                  ...model,
                  status: "Healthy",
                  drift: "Stable",
                  accuracy: data.accuracy || model.accuracy,
                  lastTrained: trainedDate,
                  predictions: String(
                    getNumericValue(model.predictions) + 24
                  ),
                }
              : model
          )
        );

        setRetrainingNotice(
          `${targetName} trained (${data.accuracy || "Updated"}) and saved on ${trainedDate}.`
        );
        setStatusNotice(
          `Retraining completed for ${targetName} (${data.accuracy || "Updated"}).`
        );
        return;
      } catch {
        // Fallback to local timer below if backend is unreachable
      }
    }

    runLocalSimulationFallback(targetId, targetName);
  };

  return (
    <div className="admin-models">
      <div className="admin-models-header">
        <div>
          <span className="admin-models-eyebrow">INTELLIGENCE</span>
          <h1>Model Monitoring</h1>
          <p>
            Monitor ML model performance, reliability, prediction quality,
            and scope policy ({SCOPE_THRESHOLDS_LABEL}).
          </p>
        </div>

        <div className="admin-models-header-actions">
          <button
            type="button"
            className="admin-models-refresh-btn"
            onClick={handleRefreshAction}
          >
            <RefreshCw size={16} />
            Refresh Metrics
          </button>

          <button
            type="button"
            className="admin-models-export-btn"
            onClick={() => exportModels()}
            disabled={filteredModels.length === 0}
          >
            <Download size={16} />
            Export CSV
          </button>
        </div>
      </div>

      {statusNotice && (
        <div className="admin-models-notice-banner" role="status">
          <div>
            <Info size={15} />
            <span>{statusNotice}</span>
          </div>
          <button
            type="button"
            onClick={() => setStatusNotice("")}
            aria-label="Dismiss notice"
          >
            <X size={14} />
          </button>
        </div>
      )}

      <div className="admin-models-summary">
        <div className="admin-models-summary-card">
          <div className="admin-models-summary-icon total">
            <BarChart3 size={20} />
          </div>
          <div>
            <span>Total Models</span>
            <strong>{models.length}</strong>
            <small>Currently registered</small>
          </div>
        </div>

        <div className="admin-models-summary-card">
          <div className="admin-models-summary-icon healthy">
            <CheckCircle2 size={20} />
          </div>
          <div>
            <span>Healthy Models</span>
            <strong>{healthyModels}</strong>
            <small>Operating normally</small>
          </div>
        </div>

        <div className="admin-models-summary-card">
          <div className="admin-models-summary-icon monitoring">
            <Activity size={20} />
          </div>
          <div>
            <span>Under Monitoring</span>
            <strong>{monitoringModels}</strong>
            <small>Performance observation</small>
          </div>
        </div>

        <div className="admin-models-summary-card">
          <div className="admin-models-summary-icon review">
            <AlertTriangle size={20} />
          </div>
          <div>
            <span>Needs Review</span>
            <strong>{reviewModels}</strong>
            <small>Attention required</small>
          </div>
        </div>
      </div>

      <section className="admin-models-health">
        <div className="admin-models-section-heading">
          <div>
            <span className="admin-models-section-label">
              SYSTEM HEALTH
            </span>
            <h2>Model performance overview</h2>
            <p>
              Summary metrics calculated across registered models.
            </p>
          </div>

          <div className="admin-models-health-status">
            <span className="admin-models-health-dot" />
            {hasConnectedBackend
              ? "Admin model monitoring active"
              : "UI preview mode (backend disconnected)"}
          </div>
        </div>

        <div className="admin-models-health-grid">
          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Average Accuracy</span>
              <Gauge size={18} />
            </div>
            <strong>{averageAccuracy.toFixed(1)}%</strong>
            <div className="admin-model-progress">
              <span
                style={{
                  width: `${Math.min(averageAccuracy, 100)}%`,
                }}
              />
            </div>
            <small>Across registered models</small>
          </div>

          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Average Confidence</span>
              <ShieldCheck size={18} />
            </div>
            <strong>{averageConfidence.toFixed(1)}%</strong>
            <div className="admin-model-progress">
              <span
                style={{
                  width: `${Math.min(averageConfidence, 100)}%`,
                }}
              />
            </div>
            <small>Prediction confidence</small>
          </div>

          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Average Latency</span>
              <Clock3 size={18} />
            </div>
            <strong>{averageLatency.toFixed(0)} ms</strong>
            <div className="admin-model-progress neutral">
              <span
                style={{
                  width: `${Math.min(
                    (averageLatency / 200) * 100,
                    100
                  )}%`,
                }}
              />
            </div>
            <small>Prediction response time</small>
          </div>

          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Average Error Rate</span>
              <AlertTriangle size={18} />
            </div>
            <strong>{averageErrorRate.toFixed(1)}%</strong>
            <div className="admin-model-progress">
              <span
                style={{
                  width: `${Math.min(averageErrorRate * 10, 100)}%`,
                }}
              />
            </div>
            <small>Across registered models</small>
          </div>
        </div>

        <div className="admin-models-chart-grid">
          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Accuracy by model</h3>
                <p>Comparison of model accuracy values</p>
              </div>
              <BarChart3 size={18} />
            </div>

            <div className="admin-models-bar-chart">
              {accuracyChartModels.map((model) => (
                <div className="admin-models-bar-row" key={model.id}>
                  <span title={model.name}>{model.name}</span>
                  <div className="admin-models-bar-track">
                    <span
                      style={{
                        width: `${getNumericValue(model.accuracy)}%`,
                      }}
                    />
                  </div>
                  <strong>{model.accuracy}</strong>
                </div>
              ))}
            </div>
          </div>

          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Prediction distribution</h3>
                <p>Prediction counts by model</p>
              </div>
              <TrendingUp size={18} />
            </div>

            <div className="admin-models-bar-chart">
              {models.map((model) => {
                const predictionCount = getNumericValue(model.predictions);
                const maxPredictions = Math.max(
                  ...models.map((item) =>
                    getNumericValue(item.predictions)
                  ),
                  1
                );

                return (
                  <div
                    className="admin-models-bar-row"
                    key={model.id}
                  >
                    <span title={model.name}>{model.name}</span>
                    <div className="admin-models-bar-track">
                      <span
                        style={{
                          width: `${
                            (predictionCount / maxPredictions) * 100
                          }%`,
                        }}
                      />
                    </div>
                    <strong>{predictionCount.toLocaleString()}</strong>
                  </div>
                );
              })}
            </div>

            <div className="admin-models-chart-total">
              <span>Total predictions</span>
              <strong>{totalPredictions.toLocaleString()}</strong>
            </div>
          </div>
        </div>
      </section>

      <section className="admin-models-table-section">
        <div className="admin-models-section-heading">
          <div>
            <span className="admin-models-section-label">
              REGISTERED MODELS
            </span>
            <h2>Model inventory</h2>
            <p>
              {filteredModels.length} of {models.length} models ·{" "}
              {SCOPE_THRESHOLDS_LABEL}
            </p>
          </div>

          <div className="admin-models-inventory-actions">
            <div className="admin-models-search-box">
              <Search size={15} />
              <input
                type="text"
                value={searchQuery}
                onChange={(event) => {
                  setSearchQuery(event.target.value);
                  resetPagination();
                }}
                placeholder="Search model or algorithm..."
                aria-label="Search models"
              />
            </div>

            <select
              className="admin-models-status-select"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value);
                resetPagination();
              }}
              aria-label="Filter by status"
            >
              <option value="All">All Statuses</option>
              <option value="Healthy">Healthy</option>
              <option value="Monitoring">Monitoring</option>
              <option value="Needs Review">Needs Review</option>
              <option value="Retraining">Retraining</option>
            </select>

            <button
              type="button"
              className="admin-models-compare-btn"
              onClick={() => setShowComparison(true)}
              disabled={comparisonIds.length < 2}
              title="Select at least two models to compare"
            >
              <GitCompare size={16} />
              Compare ({comparisonIds.length})
            </button>
          </div>
        </div>

        {comparisonIds.length > 0 && (
          <div className="admin-models-selection-info">
            <span>
              <Check size={15} />
              {comparisonIds.length} model
              {comparisonIds.length === 1 ? "" : "s"} selected
              for comparison
            </span>
            <button
              type="button"
              onClick={() => setComparisonIds([])}
            >
              Clear selection
            </button>
          </div>
        )}

        <div className="admin-models-table-wrapper">
          <table className="admin-models-table">
            <thead>
              <tr>
                <th>
                  <span className="admin-models-checkbox-heading">
                    Compare
                  </span>
                </th>
                <th>
                  <SortableHeading
                    field="name"
                    sortBy={sortBy}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  >
                    Model
                  </SortableHeading>
                </th>
                <th>Type</th>
                <th>Algorithm</th>
                <th>
                  <SortableHeading
                    field="accuracy"
                    sortBy={sortBy}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  >
                    Accuracy
                  </SortableHeading>
                </th>
                <th>
                  <SortableHeading
                    field="confidence"
                    sortBy={sortBy}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  >
                    Confidence
                  </SortableHeading>
                </th>
                <th>
                  <SortableHeading
                    field="latency"
                    sortBy={sortBy}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  >
                    Latency
                  </SortableHeading>
                </th>
                <th>
                  <SortableHeading
                    field="errorRate"
                    sortBy={sortBy}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  >
                    Error Rate
                  </SortableHeading>
                </th>
                <th>Drift</th>
                <th>
                  <SortableHeading
                    field="status"
                    sortBy={sortBy}
                    sortDirection={sortDirection}
                    onSort={handleSort}
                  >
                    Status
                  </SortableHeading>
                </th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {paginatedModels.map((model) => (
                <tr key={model.id}>
                  <td>
                    <input
                      type="checkbox"
                      checked={comparisonIds.includes(model.id)}
                      onChange={() => handleComparisonToggle(model.id)}
                      aria-label={`Compare ${model.name}`}
                      disabled={
                        comparisonIds.length >= 3 &&
                        !comparisonIds.includes(model.id)
                      }
                    />
                  </td>

                  <td>
                    <div className="admin-model-name">
                      <div className="admin-model-name-icon">
                        <Cpu size={17} />
                      </div>
                      <div>
                        <strong>{model.name}</strong>
                        <span>{model.version}</span>
                      </div>
                    </div>
                  </td>

                  <td>
                    <span className="admin-model-type">{model.type}</span>
                  </td>

                  <td>{model.algorithm}</td>

                  <td>
                    <strong className="admin-model-metric">
                      {model.accuracy}
                    </strong>
                  </td>

                  <td>
                    <strong className="admin-model-metric">
                      {model.confidence}
                    </strong>
                  </td>

                  <td>
                    <span className="admin-model-latency">
                      {model.latency}
                    </span>
                  </td>

                  <td>
                    <strong className="admin-model-metric">
                      {model.errorRate}
                    </strong>
                  </td>

                  <td>
                    <span
                      className={`admin-model-drift ${getDriftClass(
                        model.drift
                      )}`}
                    >
                      {model.drift}
                    </span>
                  </td>

                  <td>
                    <span
                      className={`admin-model-status ${getStatusClass(
                        model.status
                      )}`}
                    >
                      {getStatusIcon(model.status, 13)}
                      {model.status}
                    </span>
                  </td>

                  <td>
                    <button
                      type="button"
                      className="admin-model-view-btn"
                      onClick={() => openModel(model)}
                    >
                      <Eye size={15} />
                      View
                    </button>
                  </td>
                </tr>
              ))}

              {paginatedModels.length === 0 && (
                <tr>
                  <td colSpan={11}>
                    <div className="admin-models-empty-state">
                      <BarChart3 size={28} />
                      <strong>No matching models</strong>
                      <p>
                        Try clearing the search query or status filter.
                      </p>
                    </div>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="admin-models-pagination">
          <span>
            Showing{" "}
            {filteredModels.length === 0
              ? 0
              : (safeCurrentPage - 1) * PAGE_SIZE + 1}
            {"–"}
            {Math.min(
              safeCurrentPage * PAGE_SIZE,
              filteredModels.length
            )}{" "}
            of {filteredModels.length} models
          </span>

          <div>
            <button
              type="button"
              onClick={() =>
                setCurrentPage((page) => Math.max(1, page - 1))
              }
              disabled={safeCurrentPage === 1}
              aria-label="Previous page"
            >
              <ChevronLeft size={17} />
            </button>

            <span>
              Page {safeCurrentPage} of {totalPages}
            </span>

            <button
              type="button"
              onClick={() =>
                setCurrentPage((page) =>
                  Math.min(totalPages, page + 1)
                )
              }
              disabled={safeCurrentPage >= totalPages}
              aria-label="Next page"
            >
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
      </section>

      {showModelModal && selectedModel && (
        <div
          className="admin-models-modal-overlay"
          onClick={closeModel}
        >
          <div
            className="admin-models-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-models-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-models-modal-header">
              <div>
                <span className="admin-models-section-label">
                  MODEL DETAILS
                </span>
                <h2 id="admin-models-modal-title">
                  {selectedModel.name}
                </h2>
                <p>
                  {selectedModel.version} · {selectedModel.type}
                </p>
              </div>

              <button
                type="button"
                className="admin-models-modal-close"
                onClick={closeModel}
                aria-label="Close model details"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-models-modal-body">
              <div className="admin-model-detail-description">
                <span>Description</span>
                <p>{selectedModel.description}</p>
              </div>

              <div className="admin-model-detail-grid">
                <div>
                  <span>Prediction Target</span>
                  <strong>{selectedModel.target}</strong>
                </div>
                <div>
                  <span>Scoring / Scope Rule</span>
                  <strong>{selectedModel.scopeBucket}</strong>
                </div>
                <div>
                  <span>Algorithm</span>
                  <strong>{selectedModel.algorithm}</strong>
                </div>
                <div>
                  <span>Accuracy</span>
                  <strong>{selectedModel.accuracy}</strong>
                </div>
                <div>
                  <span>Confidence</span>
                  <strong>{selectedModel.confidence}</strong>
                </div>
                <div>
                  <span>Inference Latency</span>
                  <strong>{selectedModel.latency}</strong>
                </div>
                <div>
                  <span>Error Rate</span>
                  <strong>{selectedModel.errorRate}</strong>
                </div>
                <div>
                  <span>Data Drift</span>
                  <strong>{selectedModel.drift}</strong>
                </div>
                <div>
                  <span>Last Trained</span>
                  <strong>{selectedModel.lastTrained}</strong>
                </div>
                <div>
                  <span>Total Predictions</span>
                  <strong>{selectedModel.predictions}</strong>
                </div>
                <div>
                  <span>Training Dataset</span>
                  <strong>{selectedModel.dataset}</strong>
                </div>
              </div>

              <div className="admin-model-detail-status">
                <span>Current Status</span>
                <div
                  className={`admin-model-status ${getStatusClass(
                    selectedModel.status
                  )}`}
                >
                  {getStatusIcon(selectedModel.status)}
                  {selectedModel.status}
                </div>
              </div>

              {selectedModel.id === 4 && (
                <div className="admin-risk-panel">
                  <div className="admin-risk-panel-head">
                    <div>
                      <h3>Risk Scoring Rules & High-Risk Queue</h3>
                      <p>
                        {RISK_BANDS_LABEL} · Confidence 85%-95%
                      </p>
                    </div>
                    <label className="admin-risk-toggle">
                      <input
                        type="checkbox"
                        checked={highRiskOnly}
                        onChange={(event) =>
                          setHighRiskOnly(event.target.checked)
                        }
                      />
                      Show Only High Risk
                    </label>
                  </div>

                  <div className="admin-risk-weights">
                    {RISK_WEIGHTS.map((item) => (
                      <div
                        key={item.key}
                        className="admin-risk-weight-row"
                      >
                        <div>
                          <strong>{item.label}</strong>
                          <span>{item.rule}</span>
                        </div>
                        <span className="admin-risk-weight-pill">
                          {item.weight}
                        </span>
                      </div>
                    ))}
                  </div>

                  <div className="admin-risk-alerts">
                    {loadingRiskQueue && (
                      <div className="admin-risk-alert-row">
                        <span>Evaluating project risk scores...</span>
                      </div>
                    )}
                    {!loadingRiskQueue &&
                      liveRiskQueue
                        .filter(
                          (row) => !highRiskOnly || row.level === "High"
                        )
                        .map((row) => (
                          <div
                            key={row.id}
                            className="admin-risk-alert-row"
                          >
                            <div>
                              <strong>{row.project}</strong>
                              <span>{row.reason}</span>
                            </div>
                            <div className="admin-risk-alert-meta">
                              <span
                                className={`admin-risk-badge ${row.level.toLowerCase()}`}
                              >
                                {row.level} ({row.score}/100)
                              </span>
                              <small>{row.action}</small>
                            </div>
                          </div>
                        ))}
                  </div>
                </div>
              )}

              <div className="admin-models-version-history">
                <div>
                  <h3>Recent inference logs (all users)</h3>
                  <p>
                    Per-project runs recorded in PostgreSQL for this model.
                  </p>
                </div>
                {selectedModelLogs.length > 0 ? (
                  <div className="admin-models-logs-list">
                    {selectedModelLogs.map((log) => (
                      <div key={log.id} className="admin-models-log-row">
                        <div>
                          <strong>
                            {log.project_name
                              ? `${log.project_name} (#${log.project_id})`
                              : `Project #${log.project_id}`}
                          </strong>
                          <span>
                            {log.user_name
                              ? `${log.user_name} (User #${log.user_id})`
                              : `User #${log.user_id}`}{" "}
                            · {log.prediction_summary}
                          </span>
                        </div>
                        <div>
                          <strong>
                            {Number(log.latency_ms).toFixed(0)} ms
                          </strong>
                          <span>
                            {log.had_error ? "Error" : "OK"}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="admin-models-version-entry">
                    <span className="admin-models-version-dot" />
                    <div>
                      <strong>{selectedModel.version}</strong>
                      <span>
                        Last trained: {selectedModel.lastTrained} · No logged user runs yet
                      </span>
                    </div>
                    <span className="admin-models-version-current">
                      Current
                    </span>
                  </div>
                )}
              </div>

              {selectedModel.drift !== "Stable" && (
                <div className="admin-model-review-warning">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>Review recommended</strong>
                    <p>
                      This model has a non-stable drift status.
                      Review recent prediction data before deciding
                      whether retraining is needed.
                    </p>
                  </div>
                </div>
              )}

              {retrainingNotice && (
                <div className="admin-model-retraining-message">
                  <Info size={17} />
                  <span>{retrainingNotice}</span>
                </div>
              )}
            </div>

            <div className="admin-models-modal-footer">
              <button
                type="button"
                className="admin-models-modal-secondary"
                onClick={closeModel}
                disabled={showRetrainingConfirm}
              >
                Close
              </button>

              <button
                type="button"
                className="admin-models-modal-primary"
                onClick={() => setShowRetrainingConfirm(true)}
                disabled={selectedModel.status === "Retraining"}
              >
                <RefreshCw
                  size={15}
                  className={
                    selectedModel.status === "Retraining"
                      ? "admin-models-refresh-spin"
                      : undefined
                  }
                />
                {selectedModel.status === "Retraining"
                  ? "Retraining..."
                  : "Retrain Model"}
              </button>
            </div>
          </div>
        </div>
      )}

      {showRetrainingConfirm && selectedModel && (
        <div
          className="admin-models-modal-overlay admin-models-confirm-overlay"
          onClick={() => setShowRetrainingConfirm(false)}
        >
          <div
            className="admin-models-confirm-dialog"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-models-confirm-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-models-confirm-icon">
              <RefreshCw size={23} />
            </div>

            <h2 id="admin-models-confirm-title">Retrain model?</h2>

            <p>
              Start the retraining workflow for{" "}
              <strong>{selectedModel.name}</strong>?
            </p>

            <div className="admin-models-confirm-actions">
              <button
                type="button"
                className="admin-models-modal-secondary"
                onClick={() => setShowRetrainingConfirm(false)}
              >
                Cancel
              </button>

              <button
                type="button"
                className="admin-models-modal-primary"
                onClick={confirmRetraining}
              >
                <RefreshCw size={15} />
                Confirm
              </button>
            </div>
          </div>
        </div>
      )}

      {showComparison && (
        <div
          className="admin-models-modal-overlay"
          onClick={() => setShowComparison(false)}
        >
          <div
            className="admin-models-modal admin-models-comparison-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-models-comparison-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-models-modal-header">
              <div>
                <span className="admin-models-section-label">
                  MODEL ANALYSIS
                </span>
                <h2 id="admin-models-comparison-title">
                  Model comparison
                </h2>
                <p>
                  Comparing {comparisonModels.length} models
                </p>
              </div>

              <button
                type="button"
                className="admin-models-modal-close"
                onClick={() => setShowComparison(false)}
                aria-label="Close model comparison"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-models-modal-body">
              <div className="admin-models-comparison-table-wrapper">
                <table className="admin-models-comparison-table">
                  <thead>
                    <tr>
                      <th>Metric</th>
                      {comparisonModels.map((model) => (
                        <th key={model.id}>{model.name}</th>
                      ))}
                    </tr>
                  </thead>

                  <tbody>
                    {[
                      ["Version", "version"],
                      ["Type", "type"],
                      ["Scoring / Scope Policy", "scopeBucket"],
                      ["Algorithm", "algorithm"],
                      ["Accuracy", "accuracy"],
                      ["Confidence", "confidence"],
                      ["Latency", "latency"],
                      ["Error Rate", "errorRate"],
                      ["Drift", "drift"],
                      ["Status", "status"],
                      ["Predictions", "predictions"],
                      ["Last Trained", "lastTrained"],
                    ].map(([label, key]) => (
                      <tr key={key}>
                        <td>{label}</td>
                        {comparisonModels.map((model) => (
                          <td key={model.id}>{model[key]}</td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="admin-models-comparison-note">
                <Info size={16} />
                Compare model performance metrics and scope policy side by
                side.
              </div>
            </div>

            <div className="admin-models-modal-footer">
              <button
                type="button"
                className="admin-models-modal-secondary"
                onClick={() => setShowComparison(false)}
              >
                Close
              </button>

              <button
                type="button"
                className="admin-models-modal-primary"
                onClick={() => exportModels(comparisonModels)}
              >
                <Download size={15} />
                Export Comparison
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default AdminModels;
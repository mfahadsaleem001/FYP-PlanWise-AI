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
const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const MONITORING_ENDPOINT = "/api/admin/models/monitoring";
const TRAIN_TIMEOUT_MS = 600000;
const PAGE_SIZE = 5;

const MODEL_BACKEND_CONFIG = {
  1: {
    trainEndpoint: "/api/effort/train",
    queryParam: "test_size",
    defaultTestSize: 0.2,
    predictEndpoint: "/api/estimate-effort",
    trainable: true,
  },
  2: {
    trainEndpoint: null,
    predictEndpoint: "/api/estimate-effort",
    trainable: false,
  },
  3: {
    trainEndpoint: null,
    predictEndpoint: "/api/estimate-effort",
    trainable: false,
  },
  4: {
    trainEndpoint: "/api/risk/train",
    queryParam: "test_size",
    defaultTestSize: 0.2,
    predictEndpoint: "/api/calculate-risk",
    trainable: true,
  },
  5: {
    trainEndpoint: null,
    predictEndpoint: "/api/estimate-cost",
    trainable: false,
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

const BASE_MODEL_REGISTRY = [
  {
    id: 1,
    name: "Project Effort Estimation (Baseline)",
    version: "v1.0.0",
    type: "Regression + Scope",
    target: "Estimated Hours & Scope (<=5h / 5-12h / >12h)",
    scopeBucket: "Small (<=5h) / Medium (5-12h) / Large (>12h)",
    algorithm: "TF-IDF + Ridge",
    status: "Monitoring",
    accuracy: "N/A",
    confidence: "N/A",
    latency: "0 ms",
    errorRate: "0.0%",
    drift: "Stable",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "JOSSE SQLite",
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
    accuracy: "N/A",
    confidence: "N/A",
    latency: "0 ms",
    errorRate: "0.0%",
    drift: "Stable",
    lastTrained: "Pretrained Artifact",
    predictions: "0",
    dataset: "JOSSE Embeddings",
    description:
      "Local semantic embeddings + Ridge regressor paired with 5h/12h task scope bucketing.",
  },
  {
    id: 3,
    name: "Complexity Classification Model",
    version: "task_scope_minilm_logreg",
    type: "Classification",
    target: "Task / Project Scope Tier",
    scopeBucket: "Small (<=5h) / Medium (5-12h) / Large (>12h)",
    algorithm: "MiniLM + Logistic Regression",
    status: "Healthy",
    accuracy: "N/A",
    confidence: "N/A",
    latency: "0 ms",
    errorRate: "0.0%",
    drift: "Stable",
    lastTrained: "Pretrained Artifact",
    predictions: "0",
    dataset: "JOSSE Scope Labels",
    description:
      "Classifies work items across scope tiers with 5h/12h scope bucketing fallback.",
  },
  {
    id: 4,
    name: "Risk Classification Model",
    version: "risk_rf_model",
    type: "Risk Assessment + Classification",
    target: "Project Risk Score (0-100) & Level (Low / Medium / High)",
    scopeBucket: RISK_BANDS_LABEL,
    algorithm: "Random Forest",
    status: "Monitoring",
    accuracy: "N/A",
    confidence: "N/A",
    latency: "0 ms",
    errorRate: "0.0%",
    drift: "Stable",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "Historical & Project Risk Records",
    description:
      "Evaluates project risk (Complexity 30%, Features 25%, Tech 20%, Deadline 15%, Clarity 10%) with reasons and assignment policy.",
  },
  {
    id: 5,
    name: "Cost Estimation Model",
    version: "cost_model",
    type: "Regression + Cost Breakdown",
    target: "Total Cost (PKR), Rate/hr & 60/20/15/5 Breakdown",
    scopeBucket: "Small (1.0x) · Medium (1.4x) · Large (1.9x)",
    algorithm: "Ridge Regression",
    status: "Monitoring",
    accuracy: "N/A",
    confidence: "N/A",
    latency: "0 ms",
    errorRate: "0.0%",
    drift: "Stable",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "Historical & Project Cost Records",
    description:
      "Estimates total PKR cost from effort hours, complexity multiplier, project type, and team size with 60/20/15/5 allocation.",
  },
];

const getNumericValue = (value) => {
  if (value == null || value === "N/A") return 0;
  const parsed = Number.parseFloat(String(value).replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const hasValidAccuracy = (accuracy) =>
  accuracy != null &&
  accuracy !== "N/A" &&
  Number.isFinite(Number(String(accuracy).match(/[+-]?(?:\d+\.?\d*|\.\d+)/)?.[0]));

const getStatusClass = (status) => status.toLowerCase().replace(/\s+/g, "-");
const getDriftClass = (drift) => drift.toLowerCase().replace(/\s+/g, "-");

const formatTodayDate = () =>
  new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatAccuracy = (rawAccuracy, fallback = "N/A") => {
  if (rawAccuracy == null || rawAccuracy === "" || rawAccuracy === "N/A") {
    return fallback;
  }
  const str = String(rawAccuracy).trim();
  if (str.endsWith("%")) return str;
  const num = Number(str);
  return Number.isFinite(num) ? `${num.toFixed(3)} R²` : fallback;
};

const extractAccuracyFromPayload = (payload, fallback) =>
  formatAccuracy(
    payload?.accuracy ??
      payload?.accuracy_pct ??
      payload?.r2_score ??
      payload?.metrics?.r2 ??
      payload?.score ??
      payload?.metrics?.accuracy,
    fallback
  );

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

const getStatusIcon = (status, size = 14) => {
  switch (status) {
    case "Healthy":
      return <CheckCircle2 size={size} />;
    case "Monitoring":
      return <Activity size={size} />;
    case "Needs Review":
      return <AlertTriangle size={size} />;
    case "Retraining":
      return <RefreshCw size={size} className="admin-models-refresh-spin" />;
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
  const [models, setModels] = useState(BASE_MODEL_REGISTRY);
  const [recentLogs, setRecentLogs] = useState([]);
  const [dbSynced, setDbSynced] = useState(false);

  const [retrainingIds, setRetrainingIds] = useState({});
  const [recentlyTrainedIds, setRecentlyTrainedIds] = useState({});
  const retrainingIdsRef = useRef({});
  const recentlyTrainedIdsRef = useRef({});
  const abortControllersRef = useRef({});

  const [selectedModelId, setSelectedModelId] = useState(null);
  const [showModelModal, setShowModelModal] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("All");
  const [highRiskOnly, setHighRiskOnly] = useState(false);

  const [sortBy, setSortBy] = useState("name");
  const [sortDirection, setSortDirection] = useState("asc");
  const [currentPage, setCurrentPage] = useState(1);

  const [comparisonIds, setComparisonIds] = useState([]);
  const [showComparison, setShowComparison] = useState(false);

  const [statusNotice, setStatusNotice] = useState("");
  const [showRetrainingConfirm, setShowRetrainingConfirm] = useState(false);
  const [retrainingNotice, setRetrainingNotice] = useState("");

  useEffect(() => {
    retrainingIdsRef.current = retrainingIds;
  }, [retrainingIds]);

  useEffect(() => {
    recentlyTrainedIdsRef.current = recentlyTrainedIds;
  }, [recentlyTrainedIds]);

  const selectedModel = useMemo(
    () => models.find((model) => model.id === selectedModelId) || null,
    [models, selectedModelId]
  );

  const selectedModelConfig = selectedModel
    ? MODEL_BACKEND_CONFIG[selectedModel.id]
    : null;

  const isSelectedRetraining = selectedModel
    ? Boolean(retrainingIds[selectedModel.id])
    : false;

  const selectedModelLogs = useMemo(() => {
    if (!selectedModelId) return [];
    return recentLogs.filter(
      (log) => Number(log.model_id) === Number(selectedModelId)
    );
  }, [recentLogs, selectedModelId]);

  const liveRiskLogs = useMemo(
    () => recentLogs.filter((log) => Number(log.model_id) === 4),
    [recentLogs]
  );

  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      Object.values(controllers).forEach((ctrl) => ctrl.abort());
    };
  }, []);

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

      if (response.status === 401 || response.status === 403) {
        setDbSynced(false);
        setStatusNotice(
          "Admin authorization required to view live telemetry."
        );
        return;
      }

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
          const isRetrainingNow = Boolean(retrainingIdsRef.current[model.id]);
          if (isRetrainingNow) {
            return model;
          }

          const live = metricsMap.get(Number(model.id));
          const totalPreds = Number(live?.total_predictions || 0);
          const errorRateNum =
            live?.error_rate_pct != null ? Number(live.error_rate_pct) : 0;
          const isFreshlyTrained = Boolean(
            recentlyTrainedIdsRef.current[model.id]
          );

          let computedStatus = model.status;
          if (isFreshlyTrained) {
            computedStatus = "Healthy";
          } else if (live?.status && live.status !== "Retraining") {
            computedStatus = live.status;
          } else if (totalPreds > 0) {
            computedStatus = errorRateNum > 15 ? "Needs Review" : "Healthy";
          }

          const liveAccuracy = extractAccuracyFromPayload(live, model.accuracy);

          return {
            ...model,
            status: computedStatus,
            drift: isFreshlyTrained ? "Stable" : live?.drift || model.drift,
            predictions: totalPreds.toLocaleString(),
            accuracy: liveAccuracy,
            confidence:
              totalPreds > 0 && live?.avg_confidence != null
                ? `${Number(live.avg_confidence).toFixed(1)}%`
                : "N/A",
            latency:
              totalPreds > 0 && live?.avg_latency_ms != null
                ? `${Math.round(Number(live.avg_latency_ms))} ms`
                : "0 ms",
            errorRate: isFreshlyTrained
              ? "0.0%"
              : totalPreds > 0
              ? `${errorRateNum.toFixed(1)}%`
              : "0.0%",
            lastTrained: live?.last_trained || model.lastTrained,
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
          "Synced live model telemetry and inference logs from PostgreSQL."
        );
      }
    } catch {
      setDbSynced(false);
      if (showBanner) {
        setStatusNotice(
          "Monitoring backend unreachable. Check FastAPI server and admin token."
        );
      }
    }
  }, []);

  useEffect(() => {
    syncMonitoringFromDb(false);
  }, [syncMonitoringFromDb]);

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
    return () => window.removeEventListener("keydown", handleKeyDown);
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
      accuracy: (model) =>
        hasValidAccuracy(model.accuracy) ? getNumericValue(model.accuracy) : -1,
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

  const totalPages = Math.max(1, Math.ceil(filteredModels.length / PAGE_SIZE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const paginatedModels = filteredModels.slice(
    (safeCurrentPage - 1) * PAGE_SIZE,
    safeCurrentPage * PAGE_SIZE
  );

  const healthyModels = models.filter((m) => m.status === "Healthy").length;
  const monitoringModels = models.filter(
    (m) => m.status === "Monitoring"
  ).length;
  const reviewModels = models.filter(
    (m) => m.status === "Needs Review"
  ).length;

  const activeModelsWithAccuracy = models.filter(
    (m) => !retrainingIds[m.id] && hasValidAccuracy(m.accuracy)
  );
  const activeModelsWithConfidence = models.filter(
    (m) => !retrainingIds[m.id] && m.confidence !== "N/A"
  );
  const activeModelsWithPredictions = models.filter(
    (m) => getNumericValue(m.predictions) > 0
  );

  const averageAccuracy = activeModelsWithAccuracy.length
    ? activeModelsWithAccuracy.reduce(
        (sum, m) => sum + getNumericValue(m.accuracy),
        0
      ) / activeModelsWithAccuracy.length
    : 0;

  const averageConfidence = activeModelsWithConfidence.length
    ? activeModelsWithConfidence.reduce(
        (sum, m) => sum + getNumericValue(m.confidence),
        0
      ) / activeModelsWithConfidence.length
    : 0;

  const averageLatency = activeModelsWithPredictions.length
    ? activeModelsWithPredictions.reduce(
        (sum, m) => sum + getNumericValue(m.latency),
        0
      ) / activeModelsWithPredictions.length
    : 0;

  const averageErrorRate = activeModelsWithPredictions.length
    ? activeModelsWithPredictions.reduce(
        (sum, m) => sum + getNumericValue(m.errorRate),
        0
      ) / activeModelsWithPredictions.length
    : 0;

  const totalPredictions = models.reduce(
    (sum, m) => sum + getNumericValue(m.predictions),
    0
  );

  const accuracyChartModels = useMemo(
    () =>
      [...models].sort((a, b) => {
        const aValid = !retrainingIds[a.id] && hasValidAccuracy(a.accuracy);
        const bValid = !retrainingIds[b.id] && hasValidAccuracy(b.accuracy);
        if (aValid && !bValid) return -1;
        if (!aValid && bValid) return 1;
        return getNumericValue(b.accuracy) - getNumericValue(a.accuracy);
      }),
    [models, retrainingIds]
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
      retrainingIds[model.id]
        ? `Retraining is currently running for ${model.name}...`
        : ""
    );
  };

  const closeModel = () => {
    if (showRetrainingConfirm) return;
    setShowModelModal(false);
    setSelectedModelId(null);
    setRetrainingNotice("");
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

  const confirmRetraining = async () => {
    if (!selectedModel) return;

    const targetId = selectedModel.id;
    const targetName = selectedModel.name;
    const previousStatus = selectedModel.status;
    const previousAccuracy = selectedModel.accuracy;
    const backendCfg = MODEL_BACKEND_CONFIG[targetId];

    setShowRetrainingConfirm(false);

    if (!backendCfg?.trainEndpoint) {
      setRetrainingNotice(
        "Backend training endpoint is not configured for this model (read-only)."
      );
      return;
    }

    if (abortControllersRef.current[targetId]) {
      abortControllersRef.current[targetId].abort();
    }

    const controller = new AbortController();
    abortControllersRef.current[targetId] = controller;
    const timeoutId = setTimeout(() => controller.abort(), TRAIN_TIMEOUT_MS);

    setRetrainingIds((prev) => ({ ...prev, [targetId]: true }));
    setModels((current) =>
      current.map((model) =>
        model.id === targetId ? { ...model, status: "Retraining" } : model
      )
    );

    setRetrainingNotice(`Retraining started on backend for ${targetName}...`);
    setStatusNotice(`Retraining in progress for ${targetName}.`);

    try {
      const testSize = backendCfg.defaultTestSize ?? 0.2;
      const queryParam = backendCfg.queryParam || "test_size";
      const response = await fetch(
        `${API_BASE_URL}${backendCfg.trainEndpoint}?${queryParam}=${testSize}`,
        {
          method: "POST",
          headers: {
            ...getAuthHeaders(),
          },
          signal: controller.signal,
        }
      );

      let payload = null;
      try {
        payload = await response.json();
      } catch {
        payload = null;
      }

      if (response.status === 401 || response.status === 403) {
        const revertStatus =
          previousStatus === "Retraining" ? "Monitoring" : previousStatus;
        setModels((current) =>
          current.map((model) =>
            model.id === targetId ? { ...model, status: revertStatus } : model
          )
        );
        const msg =
          payload?.detail ||
          "Admin authorization required to retrain this model.";
        setRetrainingNotice(msg);
        setStatusNotice(msg);
        return;
      }

      if (!response.ok) {
        const rawDetail = payload?.detail || payload?.message || `HTTP ${response.status}`;
        const detail = typeof rawDetail === "string" ? rawDetail : JSON.stringify(rawDetail);
        throw new Error(detail);
      }

      if (payload?.status === "queued" || payload?.status === "running") {
        const runId = payload.training_run_id;
        if (!runId) throw new Error("Training was queued without a run ID.");
        const deadline = Date.now() + TRAIN_TIMEOUT_MS;
        let result = payload;
        while (["queued", "running"].includes(result?.status) && Date.now() < deadline) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const statusResponse = await fetch(
            `${API_BASE_URL}/api/effort/train/${runId}`,
            { headers: { ...getAuthHeaders() }, signal: controller.signal }
          );
          const statusPayload = await statusResponse.json().catch(() => ({}));
          if (!statusResponse.ok) {
            throw new Error(statusPayload?.detail || `Training status check failed (HTTP ${statusResponse.status}).`);
          }
          result = statusPayload;
        }
        if (["queued", "running"].includes(result?.status)) {
          throw new Error(`Training is still running after ${Math.round(TRAIN_TIMEOUT_MS / 60000)} minutes. Check the monitoring page for its run status.`);
        }
        if (result?.status !== "completed" && result?.status !== "trained") {
          throw new Error(result?.error || "Backend training failed.");
        }
        payload = result;
      }

      const trainedDate = payload?.last_trained || formatTodayDate();
      const updatedAccuracy = extractAccuracyFromPayload(
        payload,
        previousAccuracy
      );

      setRecentlyTrainedIds((prev) => ({ ...prev, [targetId]: true }));

      setModels((current) =>
        current.map((model) =>
          model.id === targetId
            ? {
                ...model,
                status: "Healthy",
                drift: "Stable",
                errorRate: "0.0%",
                accuracy: updatedAccuracy,
                dataset: payload?.dataset_source || model.dataset,
                lastTrained: trainedDate,
              }
            : model
        )
      );

      setRetrainingNotice(
        `${targetName} trained (${updatedAccuracy}) and saved on ${trainedDate}.`
      );
      setStatusNotice(
        `Retraining completed for ${targetName} (${updatedAccuracy}) — Healthy.`
      );
    } catch (err) {
      const isTimeout = err?.name === "AbortError";
      const detail = isTimeout
        ? `Training timed out after ${Math.round(TRAIN_TIMEOUT_MS / 1000)}s. Check FastAPI worker logs.`
        : err?.message || "Backend training request failed.";

      const fallbackStatus =
        previousStatus === "Healthy" ? "Healthy" : "Needs Review";

      setModels((current) =>
        current.map((model) =>
          model.id === targetId ? { ...model, status: fallbackStatus } : model
        )
      );
      setRetrainingNotice(`Retraining failed: ${detail}`);
      setStatusNotice(`Retraining failed for ${targetName} (${detail}).`);
    } finally {
      clearTimeout(timeoutId);
      delete abortControllersRef.current[targetId];
      setRetrainingIds((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
    }
  };

  return (
    <div className="admin-models">
      <div className="admin-models-header">
        <div>
          <span className="admin-models-eyebrow">INTELLIGENCE</span>
          <h1>Model Monitoring</h1>
          <p>
            Monitor ML model performance, reliability, prediction quality, and
            scope policy ({SCOPE_THRESHOLDS_LABEL}).
          </p>
        </div>

        <div className="admin-models-header-actions">
          <button
            type="button"
            className="admin-models-refresh-btn"
            onClick={() => syncMonitoringFromDb(true)}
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
            <small>Awaiting training / runs</small>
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
            <span className="admin-models-section-label">SYSTEM HEALTH</span>
            <h2>Model performance overview</h2>
            <p>Live metrics aggregated from PostgreSQL telemetry.</p>
          </div>

          <div className="admin-models-health-status">
            <span className="admin-models-health-dot" />
            {dbSynced
              ? "Connected to PostgreSQL telemetry"
              : "Waiting for backend telemetry"}
          </div>
        </div>

        <div className="admin-models-health-grid">
          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Average Accuracy / R²</span>
              <Gauge size={18} />
            </div>
            <strong>
              {activeModelsWithAccuracy.length
                ? averageAccuracy.toFixed(3)
                : "N/A"}
            </strong>
            <div className="admin-model-progress">
              <span
                style={{
                  width: `${Math.min(Math.max(averageAccuracy, 0), 100)}%`,
                }}
              />
            </div>
            <small>
              {activeModelsWithAccuracy.length} of {models.length} trained
            </small>
          </div>

          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Average Confidence</span>
              <ShieldCheck size={18} />
            </div>
            <strong>
              {activeModelsWithConfidence.length
                ? `${averageConfidence.toFixed(1)}%`
                : "N/A"}
            </strong>
            <div className="admin-model-progress">
              <span style={{ width: `${Math.min(averageConfidence, 100)}%` }} />
            </div>
            <small>From live inference logs</small>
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
                  width: `${Math.min((averageLatency / 200) * 100, 100)}%`,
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
                style={{ width: `${Math.min(averageErrorRate * 10, 100)}%` }}
              />
            </div>
            <small>From live inference logs</small>
          </div>
        </div>

        <div className="admin-models-chart-grid">
          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Accuracy / R² by model</h3>
                <p>Classification accuracy or regression R² reported by each model</p>
              </div>
              <BarChart3 size={18} />
            </div>

            <div className="admin-models-bar-chart">
              {accuracyChartModels.map((model) => {
                const isRetrainingNow = Boolean(retrainingIds[model.id]);
                const validAcc =
                  !isRetrainingNow && hasValidAccuracy(model.accuracy);
                const barWidth = validAcc
                  ? Math.min(100, Math.max(0, getNumericValue(model.accuracy)))
                  : 0;
                const labelText = isRetrainingNow
                  ? "Retraining..."
                  : validAcc
                  ? model.accuracy
                  : "N/A";

                return (
                  <div className="admin-models-bar-row" key={model.id}>
                    <span title={model.name}>{model.name}</span>
                    <div className="admin-models-bar-track">
                      <span style={{ width: `${barWidth}%` }} />
                    </div>
                    <strong>{labelText}</strong>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Prediction distribution</h3>
                <p>Live prediction counts from database</p>
              </div>
              <TrendingUp size={18} />
            </div>

            <div className="admin-models-bar-chart">
              {models.map((model) => {
                const predictionCount = getNumericValue(model.predictions);
                const maxPredictions = Math.max(
                  ...models.map((item) => getNumericValue(item.predictions)),
                  1
                );

                return (
                  <div className="admin-models-bar-row" key={model.id}>
                    <span title={model.name}>{model.name}</span>
                    <div className="admin-models-bar-track">
                      <span
                        style={{
                          width: `${
                            predictionCount > 0
                              ? (predictionCount / maxPredictions) * 100
                              : 0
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
              {comparisonIds.length === 1 ? "" : "s"} selected for comparison
            </span>
            <button type="button" onClick={() => setComparisonIds([])}>
              Clear selection
            </button>
          </div>
        )}

        <div className="admin-models-table-wrapper">
          <table className="admin-models-table">
            <thead>
              <tr>
                <th>
                  <span className="admin-models-checkbox-heading">Compare</span>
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
                    Accuracy / R²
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
                      {retrainingIds[model.id]
                        ? "Retraining..."
                        : model.accuracy}
                    </strong>
                  </td>

                  <td>
                    <strong className="admin-model-metric">
                      {model.confidence}
                    </strong>
                  </td>

                  <td>
                    <span className="admin-model-latency">{model.latency}</span>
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
                      <p>Try clearing the search query or status filter.</p>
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
            {Math.min(safeCurrentPage * PAGE_SIZE, filteredModels.length)} of{" "}
            {filteredModels.length} models
          </span>

          <div>
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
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
                setCurrentPage((page) => Math.min(totalPages, page + 1))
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
        <div className="admin-models-modal-overlay" onClick={closeModel}>
          <div
            className="admin-models-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="admin-models-modal-title"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="admin-models-modal-header">
              <div>
                <span className="admin-models-section-label">MODEL DETAILS</span>
                <h2 id="admin-models-modal-title">{selectedModel.name}</h2>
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
                  <span>Accuracy / R²</span>
                  <strong>
                    {isSelectedRetraining
                      ? "Retraining..."
                      : selectedModel.accuracy}
                  </strong>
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
                      <h3>Risk Scoring Rules & Live Risk Queue</h3>
                      <p>
                        {RISK_BANDS_LABEL} · Live PostgreSQL Risk Runs
                      </p>
                    </div>
                    <div className="admin-risk-panel-actions">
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
                  </div>

                  <div className="admin-risk-weights">
                    {RISK_WEIGHTS.map((item) => (
                      <div key={item.key} className="admin-risk-weight-row">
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
                    {liveRiskLogs
                      .filter(
                        (log) =>
                          !highRiskOnly ||
                          String(log.prediction_summary || "")
                            .toLowerCase()
                            .includes("high")
                      )
                      .map((log) => (
                        <div key={log.id} className="admin-risk-alert-row">
                          <div>
                            <strong>
                              {log.project_name || `Project #${log.project_id}`}
                            </strong>
                            <span>{log.prediction_summary}</span>
                          </div>
                          <div className="admin-risk-alert-meta">
                            <small>
                              {Number(log.latency_ms || 0).toFixed(0)} ms
                            </small>
                          </div>
                        </div>
                      ))}

                    {liveRiskLogs.length === 0 && (
                      <div className="admin-risk-alert-row">
                        <span>
                          No live risk evaluations recorded in PostgreSQL yet.
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className="admin-models-version-history">
                <div>
                  <h3>Recent inference logs (all users)</h3>
                  <p>Per-project runs recorded in PostgreSQL for this model.</p>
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
                          <strong>{Number(log.latency_ms).toFixed(0)} ms</strong>
                          <span>{log.had_error ? "Error" : "OK"}</span>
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
                        Last trained: {selectedModel.lastTrained} · No logged
                        user runs yet
                      </span>
                    </div>
                    <span className="admin-models-version-current">Current</span>
                  </div>
                )}
              </div>

              {selectedModel.status === "Needs Review" && (
                <div className="admin-model-review-warning">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>Review recommended</strong>
                    <p>
                      High error rate or failed training detected. Retrain this
                      model on updated dataset records to restore Healthy
                      status.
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
                disabled={
                  isSelectedRetraining || !selectedModelConfig?.trainEndpoint
                }
              >
                <RefreshCw
                  size={15}
                  className={
                    isSelectedRetraining
                      ? "admin-models-refresh-spin"
                      : undefined
                  }
                />
                {isSelectedRetraining
                  ? "Retraining..."
                  : selectedModelConfig?.trainEndpoint
                  ? "Retrain Model"
                  : "Pretrained (Read-only)"}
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
              Start the backend training workflow for{" "}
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
                <h2 id="admin-models-comparison-title">Model comparison</h2>
                <p>Comparing {comparisonModels.length} models</p>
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
                Compare live model performance metrics and scope policy side by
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

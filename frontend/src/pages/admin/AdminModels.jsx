import { adminFetch } from "../../services/adminSession";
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
  Upload,
  X,
} from "lucide-react";

import "./AdminModels.css";

const SCOPE_THRESHOLDS_LABEL = "Small <= 5h · Medium 5-12h · Large > 12h";
const RISK_BANDS_LABEL = "Low 0-30 · Medium 31-65 · High 66-84 · Critical 85-100";
const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";
const MONITORING_ENDPOINT = "/api/admin/models/monitoring";
const TRAIN_TIMEOUT_MS = 600000;
const PAGE_SIZE = 5;
const TRAINED_LOCK_KEY = "planwise_trained_models_v1";

const MODEL_BACKEND_CONFIG = {
  1: {
    trainEndpoint: "/api/effort/train",
    uploadTrainEndpoint: "/api/effort/train-upload",
    accept: ".csv",
    queryParam: "test_size",
    defaultTestSize: 0.2,
    predictEndpoint: "/api/estimate-effort",
    trainable: true,
    actionLabel: "Retrain Model",
    uploadLabel: "Select Dataset & Train",
  },
  2: {
    trainEndpoint: "/api/models/2/train",
    uploadTrainEndpoint: "/api/models/2/train-upload",
    accept: ".csv",
    statusEndpoint: (runId) => `/api/models/2/train/${runId}`,
    predictEndpoint: "/api/estimate-effort",
    trainable: true,
    actionLabel: "Retrain Model",
    uploadLabel: "Select Dataset & Train",
  },
  3: {
    trainEndpoint: "/api/models/3/train",
    uploadTrainEndpoint: "/api/models/3/train-upload",
    accept: ".csv",
    statusEndpoint: (runId) => `/api/models/3/train/${runId}`,
    predictEndpoint: "/api/estimate-effort",
    trainable: true,
    actionLabel: "Retrain Model",
    uploadLabel: "Select Dataset & Train",
  },
  4: {
    trainEndpoint: "/api/risk/train",
    uploadTrainEndpoint: "/api/risk/train-upload",
    accept: ".csv",
    queryParam: "test_size",
    defaultTestSize: 0.2,
    predictEndpoint: "/api/calculate-risk",
    trainable: true,
    actionLabel: "Retrain Model",
    uploadLabel: "Select Dataset & Train",
  },
  5: {
    trainEndpoint: "/api/cost/train",
    uploadTrainEndpoint: "/api/cost/train-upload",
    accept: ".csv",
    predictEndpoint: "/api/estimate-cost",
    trainable: true,
    actionLabel: "Retrain Model",
    uploadLabel: "Select Dataset & Train",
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
    macroF1: "N/A",
    confidence: "N/A",
    latency: "N/A",
    errorRate: "N/A",
    drift: "Stable",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "JOSSE SQLite",
    artifact: "effort_tfidf_ridge",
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
    status: "Monitoring",
    accuracy: "N/A",
    macroF1: "N/A",
    confidence: "N/A",
    latency: "N/A",
    errorRate: "N/A",
    drift: "Stable",
    lastTrained: "Pretrained Artifact",
    predictions: "0",
    dataset: "JOSSE (23,186 records)",
    artifact: "minilm_ridge",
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
    status: "Monitoring",
    accuracy: "N/A",
    macroF1: "N/A",
    confidence: "N/A",
    latency: "N/A",
    errorRate: "N/A",
    drift: "Stable",
    lastTrained: "Pretrained Artifact",
    predictions: "0",
    dataset: "JOSSE (23,186 records)",
    artifact: "task_scope_minilm_logreg",
    description:
      "Classifies work items across scope tiers with 5h/12h scope bucketing fallback.",
  },
  {
    id: 4,
    name: "Risk Classification Model",
    version: "risk_full_pipeline_hgb",
    type: "4-Class Risk Assessment",
    target: "Risk Score (0-100) & Level (Low / Medium / High / Critical)",
    scopeBucket: RISK_BANDS_LABEL,
    algorithm: "HistGradientBoosting (50+ features)",
    status: "Monitoring",
    accuracy: "N/A",
    macroF1: "N/A",
    confidence: "N/A",
    latency: "N/A",
    errorRate: "N/A",
    drift: "Stable",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "risk_training_records (4,000 rows)",
    artifact: "risk_full_pipeline.joblib",
    description:
      "4-class risk pipeline trained on real historical records with unclamped class probabilities, reasons, and assignment policy.",
  },
  {
    id: 5,
    name: "Cost Estimation Model",
    version: "cost_model_pkr_calibrated",
    type: "Regression + PKR Breakdown",
    target: "Total Cost (PKR), Rate/hr & 60/20/15/5 Breakdown",
    scopeBucket: "Small (1.0x) · Medium (1.4x) · Large (1.9x)",
    algorithm: "Calibrated Ridge Regression",
    status: "Monitoring",
    accuracy: "N/A",
    macroF1: "N/A",
    confidence: "N/A",
    latency: "N/A",
    errorRate: "N/A",
    drift: "Stable",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "cost_training_records (4,000 rows)",
    artifact: "cost_model.pkl",
    description:
      "Estimates total PKR cost calibrated to software house rates from effort hours, complexity multiplier, and team size.",
  },
];

const EFFORT_RUN_NAMES = new Set([
  "word_char_ridge",
  "word_ridge_1",
  "word_ridge_10",
  "Project Effort Estimation",
]);

const RISK_RUN_NAMES = new Set([
  "risk_full_pipeline_hgb",
  "Risk Classification Model",
  "risk_rf_model",
]);

const COST_RUN_NAMES = new Set([
  "cost_model",
  "cost_model_pkr_calibrated",
  "Cost Estimation Model",
]);

const MODEL_RUN_ALIASES = {
  1: [
    "effort",
    "effort_baseline",
    "effort_estimator",
    "word_char_ridge",
    "word_ridge",
  ],
  2: ["semantic_effort_minilm_ridge", "minilm_ridge", "minilm + ridge"],
  3: ["task_scope_minilm_logreg", "scope", "complexity", "minilm + logistic"],
  4: ["risk", "risk_classifier", "risk_full_pipeline", "histgradientboosting"],
  5: ["cost", "cost_estimator", "cost_model", "ridge"],
};

const formatDatasetLabel = (rawSource = "") => {
  const value = String(rawSource || "").trim();
  if (!value) return "Default Dataset";

  // Strip trailing parenthetical metadata like "(C:\Users\...; sha256:...)" or "(4,000 rows)"
  const primaryPart = value.split(" (")[0].trim();

  if (primaryPart.includes(":") && !/^[A-Za-z]:\\/.test(primaryPart)) {
    const [prefix, rest] = primaryPart.split(":");
    return rest ? `${prefix} (${rest})` : prefix;
  }

  const baseName =
    primaryPart.replace(/\\/g, "/").split("/").pop() || primaryPart;

  return baseName.replace(/_[0-9a-f]{8}(?=\.csv$)/i, "") || "Uploaded CSV";
};

const extractSourceMeta = (rawSource = "") => {
  const value = String(rawSource || "").trim();
  const hashMatch = value.match(/sha256:[0-9a-f]+/i);
  const rowsMatch = value.match(/\(([\d,]+ (?:rows|records))\)/i);
  return {
    fullText: value,
    sha256: hashMatch ? hashMatch[0] : null,
    rowsText: rowsMatch ? rowsMatch[1] : null,
  };
};

const renderDatasetBadge = (rawSource, extraRowsLabel = "") => {
  const label = formatDatasetLabel(rawSource);
  const meta = extractSourceMeta(rawSource);
  const rowsSuffix = extraRowsLabel || (meta.rowsText ? ` (${meta.rowsText})` : "");

  return (
    <span
      className="admin-models-dataset-pill"
      title={meta.fullText || label}
    >
      <span>
        {label}
        {rowsSuffix}
      </span>
    </span>
  );
};

const readTrainedLocks = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(TRAINED_LOCK_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
};

const writeTrainedLock = (modelId, meta = {}) => {
  try {
    const current = readTrainedLocks();
    const key = String(modelId);
    const existing = current[key] || {};
    current[key] = {
      trained: true,
      dataset: meta.dataset || existing.dataset || "",
      artifact: meta.artifact || existing.artifact || "",
      lastTrained: meta.lastTrained || existing.lastTrained || "",
    };
    localStorage.setItem(TRAINED_LOCK_KEY, JSON.stringify(current));
  } catch {
    // ignore storage quota errors
  }
};

const needsDatasetForModel = (model) =>
  model.status !== "Healthy" && model.status !== "Retraining";

const getNumericValue = (value) => {
  if (value == null || value === "N/A") return 0;
  const parsed = Number.parseFloat(String(value).replace(/[^0-9.+-]/g, ""));
  return Number.isFinite(parsed) ? parsed : 0;
};

const parseScore = (accuracy) => {
  if (accuracy == null || accuracy === "" || accuracy === "N/A") return null;
  const str = String(accuracy).trim();
  const isPercent = str.endsWith("%");
  const match = str.match(/[+-]?(?:\d+\.?\d*|\.\d+)/)?.[0];
  const num = match == null ? Number.NaN : Number(match);
  if (!Number.isFinite(num)) return null;
  return { value: num, isPercent };
};

const getStatusClass = (status) => status.toLowerCase().replace(/\s+/g, "-");
const getDriftClass = (drift) => drift.toLowerCase().replace(/\s+/g, "-");

const formatTodayDate = () =>
  new Date().toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

const formatAccuracy = (rawAccuracy, fallback = "N/A") => {
  const parsed = parseScore(rawAccuracy);
  if (!parsed) return fallback;
  return parsed.isPercent
    ? `${parsed.value.toFixed(2)}%`
    : `${parsed.value.toFixed(3)} R²`;
};

const formatMacroF1 = (rawF1, fallback = "N/A") => {
  const num = Number(rawF1);
  if (rawF1 == null || rawF1 === "" || !Number.isFinite(num)) return fallback;
  return num <= 1 ? (num * 100).toFixed(2) : num.toFixed(2);
};

const extractAccuracyFromPayload = (payload, fallback) =>
  formatAccuracy(
    payload?.accuracy_pct ??
      payload?.metrics?.accuracy_pct ??
      payload?.accuracy ??
      payload?.r2_score ??
      payload?.r2 ??
      payload?.metrics?.r2 ??
      payload?.score ??
      payload?.metrics?.accuracy,
    fallback
  );

const findLatestRunForModel = (modelId, runs = []) => {
  const idNum = Number(modelId);
  const completedRuns = runs.filter((r) => r.status === "completed");
  const pool = completedRuns.length ? completedRuns : runs;

  const exactIdMatch = pool.find((r) => Number(r?.model_id) === idNum);
  if (exactIdMatch) return exactIdMatch;

  if (idNum === 1) {
    const named = pool.find((r) => EFFORT_RUN_NAMES.has(r.model_name));
    if (named) return named;
  }
  if (idNum === 4) {
    const named = pool.find(
      (r) =>
        RISK_RUN_NAMES.has(r.model_name) ||
        String(r.model_name || "").toLowerCase().includes("risk")
    );
    if (named) return named;
  }
  if (idNum === 5) {
    const named = pool.find(
      (r) =>
        COST_RUN_NAMES.has(r.model_name) ||
        String(r.model_name || "").toLowerCase().includes("cost")
    );
    if (named) return named;
  }

  const aliases = MODEL_RUN_ALIASES[idNum] || [];
  return (
    pool.find((r) => {
      const hay = `${r?.model_name || ""} ${r?.model_type || ""}`.toLowerCase();
      return aliases.some((alias) => hay.includes(alias));
    }) || null
  );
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
  const [models, setModels] = useState(() => {
    const locks = readTrainedLocks();
    return BASE_MODEL_REGISTRY.map((model) => {
      const lock = locks[String(model.id)];
      if (!lock?.trained) return model;
      return {
        ...model,
        status: "Healthy",
        drift: "Stable",
        dataset: lock.dataset || model.dataset,
        artifact: lock.artifact || model.artifact,
        lastTrained: lock.lastTrained || model.lastTrained,
      };
    });
  });
  const [recentLogs, setRecentLogs] = useState([]);
  const [trainingRuns, setTrainingRuns] = useState([]);
  const [dbSynced, setDbSynced] = useState(false);

  const [retrainingIds, setRetrainingIds] = useState({});
  const [recentlyTrainedIds, setRecentlyTrainedIds] = useState({});
  const [pendingUploads, setPendingUploads] = useState({});
  const retrainingIdsRef = useRef({});
  const recentlyTrainedIdsRef = useRef({});
  const abortControllersRef = useRef({});
  const fileInputRefs = useRef({});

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

  const selectedModelNeedsDataset = selectedModel
    ? needsDatasetForModel(selectedModel)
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

  const uniqueTrainingRuns = useMemo(() => {
    const seen = new Set();
    return trainingRuns.filter((run) => {
      const key =
        run?.id != null
          ? `id:${run.id}`
          : `${run?.model_name}-${run?.trained_at}-${run?.status}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [trainingRuns]);

  useEffect(() => {
    const controllers = abortControllersRef.current;
    return () => {
      Object.values(controllers).forEach((ctrl) => ctrl.abort());
    };
  }, []);

  const syncMonitoringFromDb = useCallback(async (showBanner = false) => {
    try {
      const response = await adminFetch(
        `${API_BASE_URL}${MONITORING_ENDPOINT}?limit=100`,
        { headers: { ...getAuthHeaders() } }
      );

      if (response.status === 403) {
        setDbSynced(false);
        setStatusNotice("Admin authorization required to view live telemetry.");
        return;
      }

      if (!response.ok) {
        throw new Error("Monitoring endpoint failed");
      }

      const data = await response.json();
      const runs = Array.isArray(data.latest_training_runs)
        ? data.latest_training_runs
        : [];
      const metricsMap = new Map(
        (data.metrics_by_model || []).map((row) => [Number(row.model_id), row])
      );
      const locks = readTrainedLocks();

      setModels((prev) =>
        prev.map((model) => {
          if (retrainingIdsRef.current[model.id]) return model;

          const live = metricsMap.get(Number(model.id));
          const run = findLatestRunForModel(model.id, runs);
          const totalPreds = Number(live?.total_predictions || 0);
          const errorRateNum =
            live?.error_rate_pct != null ? Number(live.error_rate_pct) : 0;
          const isFreshlyTrained = Boolean(
            recentlyTrainedIdsRef.current[model.id]
          );
          const hasPersistedLock = Boolean(locks[String(model.id)]?.trained);

          const runStatus = (run?.status || "").toLowerCase();
          const liveStatus = (live?.status || "").trim();

          let computedStatus = "Monitoring";
          if (runStatus === "running" || runStatus === "queued") {
            computedStatus = "Retraining";
          } else if (runStatus === "failed") {
            computedStatus = "Needs Review";
          } else if (runStatus === "completed") {
            const isHealthyRun = run?.r2 == null || Number(run.r2) >= 0;
            computedStatus = isHealthyRun ? "Healthy" : "Needs Review";
            if (isHealthyRun) {
              writeTrainedLock(model.id, {
                dataset: run.dataset_source,
                artifact: run.artifact_path,
                lastTrained: run.trained_at
                  ? new Date(run.trained_at).toLocaleDateString()
                  : model.lastTrained,
              });
            }
          } else if (hasPersistedLock || isFreshlyTrained) {
            computedStatus = "Healthy";
          } else if (
            liveStatus &&
            liveStatus !== "Retraining" &&
            liveStatus !== "Monitoring"
          ) {
            computedStatus = liveStatus;
          } else if (totalPreds > 0) {
            computedStatus = errorRateNum > 15 ? "Needs Review" : "Healthy";
          }

          const rawScore =
            run?.accuracy_pct != null
              ? `${Number(run.accuracy_pct).toFixed(2)}%`
              : live?.accuracy != null
              ? live.accuracy
              : run?.r2 != null
              ? run.r2
              : null;

          const liveAccuracy =
            rawScore != null
              ? formatAccuracy(rawScore, model.accuracy)
              : model.accuracy;

          const liveMacroF1 =
            run?.macro_f1 != null
              ? formatMacroF1(run.macro_f1, model.macroF1)
              : model.macroF1;

          const trainedTimestamp = run?.trained_at
            ? new Date(run.trained_at).toLocaleDateString()
            : live?.last_run_at
            ? new Date(live.last_run_at).toLocaleDateString()
            : locks[String(model.id)]?.lastTrained || model.lastTrained;

          const datasetLabel = run?.dataset_source
            ? run.dataset_rows
              ? `${run.dataset_source} (${Number(
                  run.dataset_rows
                ).toLocaleString()} rows)`
              : run.dataset_source
            : locks[String(model.id)]?.dataset || model.dataset;

          return {
            ...model,
            status: computedStatus,
            drift:
              runStatus === "completed" || isFreshlyTrained || hasPersistedLock
                ? "Stable"
                : live?.drift || model.drift,
            predictions: totalPreds.toLocaleString(),
            accuracy: liveAccuracy,
            macroF1: liveMacroF1,
            dataset: datasetLabel,
            artifact:
              run?.artifact_path ||
              locks[String(model.id)]?.artifact ||
              model.artifact,
            confidence:
              totalPreds > 0 && live?.avg_confidence != null
                ? `${Number(live.avg_confidence).toFixed(1)}%`
                : "N/A",
            latency:
              totalPreds > 0 && live?.avg_latency_ms != null
                ? `${Math.round(Number(live.avg_latency_ms))} ms`
                : "0 ms",
            errorRate: totalPreds > 0 ? `${errorRateNum.toFixed(1)}%` : "N/A",
            lastTrained: trainedTimestamp,
          };
        })
      );

      setRecentLogs(
        Array.isArray(data.recent_inference_logs)
          ? data.recent_inference_logs
          : []
      );
      setTrainingRuns(runs);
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
        model.type.toLowerCase().includes(normalizedQuery) ||
        model.dataset.toLowerCase().includes(normalizedQuery) ||
        formatDatasetLabel(model.dataset)
          .toLowerCase()
          .includes(normalizedQuery);
      return matchesStatus && matchesSearch;
    });

    const sortableFields = {
      name: (model) => model.name.toLowerCase(),
      accuracy: (model) => {
        const parsed = parseScore(model.accuracy);
        if (!parsed) return -999;
        return parsed.isPercent ? parsed.value / 100 : parsed.value;
      },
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
  const reviewModels = models.filter((m) => m.status === "Needs Review").length;

  const pctModelsWithAccuracy = models.filter((m) => {
    if (retrainingIds[m.id]) return false;
    const parsed = parseScore(m.accuracy);
    return parsed?.isPercent;
  });

  const averageAccuracyPct = pctModelsWithAccuracy.length
    ? pctModelsWithAccuracy.reduce(
        (sum, m) => sum + parseScore(m.accuracy).value,
        0
      ) / pctModelsWithAccuracy.length
    : null;

  const activeModelsWithConfidence = models.filter(
    (m) => !retrainingIds[m.id] && m.confidence !== "N/A"
  );
  const activeModelsWithPredictions = models.filter(
    (m) => getNumericValue(m.predictions) > 0
  );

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
        const aParsed = !retrainingIds[a.id] ? parseScore(a.accuracy) : null;
        const bParsed = !retrainingIds[b.id] ? parseScore(b.accuracy) : null;
        if (aParsed && !bParsed) return -1;
        if (!aParsed && bParsed) return 1;
        const aNorm = aParsed
          ? aParsed.isPercent
            ? aParsed.value / 100
            : aParsed.value
          : -999;
        const bNorm = bParsed
          ? bParsed.isPercent
            ? bParsed.value / 100
            : bParsed.value
          : -999;
        return bNorm - aNorm;
      }),
    [models, retrainingIds]
  );

  const telemetryTrend = useMemo(() => {
    const rows = [...recentLogs]
      .filter((log) => Number.isFinite(Number(log.latency_ms)))
      .sort((a, b) => new Date(a.created_at) - new Date(b.created_at))
      .slice(-24);
    const maxLatency = Math.max(
      ...rows.map((row) => Number(row.latency_ms)),
      1
    );
    const point = (value, index, max) =>
      `${rows.length < 2 ? 50 : (index / (rows.length - 1)) * 100},${
        36 - (value / max) * 30
      }`;
    return {
      latency: rows
        .map((row, index) => point(Number(row.latency_ms), index, maxLatency))
        .join(" "),
      errors: rows
        .map((row, index) => point(row.had_error ? 1 : 0, index, 1))
        .join(" "),
      count: rows.length,
    };
  }, [recentLogs]);

  const effortTraining = useMemo(
    () =>
      uniqueTrainingRuns.find(
        (run) => EFFORT_RUN_NAMES.has(run.model_name) && run.mae_hours != null
      ),
    [uniqueTrainingRuns]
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

  const triggerDatasetPicker = (modelId) => {
    fileInputRefs.current[modelId]?.click();
  };

  const openModel = (model) => {
    setSelectedModelId(model.id);
    setShowModelModal(true);
    setRetrainingNotice(
      retrainingIds[model.id]
        ? `Retraining is currently running for ${model.name}...`
        : needsDatasetForModel(model)
        ? "Model is not Healthy yet. Select a .csv dataset file to upload and retrain."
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
      ["Accuracy / R²", "accuracy"],
      ["Macro F1", "macroF1"],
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

  const handleDatasetSelected = async (model, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    const targetId = model.id;
    const targetName = model.name;
    const previousStatus = model.status;
    const previousAccuracy = model.accuracy;
    const previousMacroF1 = model.macroF1;
    const backendCfg = MODEL_BACKEND_CONFIG[targetId];

    const fileName = (file.name || "").trim().toLowerCase();
    const mimeType = (file.type || "").trim().toLowerCase();
    const isCsv =
      fileName.endsWith(".csv") &&
      (!mimeType ||
        mimeType === "text/csv" ||
        mimeType === "application/csv" ||
        mimeType === "application/vnd.ms-excel" ||
        mimeType === "text/plain");

    if (!isCsv) {
      const msg = `Only .csv files are allowed for "${targetName}". Selected "${file.name}" was rejected.`;
      setRetrainingNotice(msg);
      setStatusNotice(msg);
      return;
    }

    if (!backendCfg?.uploadTrainEndpoint) {
      setRetrainingNotice(
        "Dataset upload training endpoint is not configured for this model."
      );
      return;
    }

    if (abortControllersRef.current[targetId]) {
      abortControllersRef.current[targetId].abort();
    }

    const controller = new AbortController();
    abortControllersRef.current[targetId] = controller;
    const timeoutId = setTimeout(() => controller.abort(), TRAIN_TIMEOUT_MS);

    setPendingUploads((prev) => ({ ...prev, [targetId]: file.name }));
    setRetrainingIds((prev) => ({ ...prev, [targetId]: true }));
    setModels((current) =>
      current.map((m) =>
        m.id === targetId ? { ...m, status: "Retraining" } : m
      )
    );

    const startMsg = `Uploading "${file.name}" and retraining ${targetName}...`;
    setRetrainingNotice(startMsg);
    setStatusNotice(startMsg);

    try {
      const formData = new FormData();
      formData.append("file", file);
      if (backendCfg.queryParam === "test_size") {
        formData.append(
          "test_size",
          String(backendCfg.defaultTestSize ?? 0.2)
        );
      }

      const response = await adminFetch(
        `${API_BASE_URL}${backendCfg.uploadTrainEndpoint}`,
        {
          method: "POST",
          headers: { ...getAuthHeaders() },
          body: formData,
          signal: controller.signal,
        }
      );

      const payload = await response.json().catch(() => null);

      if (response.status === 403) {
        const revertStatus =
          previousStatus === "Retraining" ? "Monitoring" : previousStatus;
        setModels((current) =>
          current.map((m) =>
            m.id === targetId ? { ...m, status: revertStatus } : m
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
        const rawDetail =
          payload?.detail || payload?.message || `HTTP ${response.status}`;
        const detail =
          typeof rawDetail === "string" ? rawDetail : JSON.stringify(rawDetail);
        throw new Error(detail);
      }

      const trainedDate = payload?.last_trained || formatTodayDate();
      const updatedAccuracy = extractAccuracyFromPayload(
        payload,
        previousAccuracy
      );
      const updatedMacroF1 = formatMacroF1(
        payload?.macro_f1 ?? payload?.metrics?.macro_f1,
        previousMacroF1
      );
      const r2Value = payload?.metrics?.r2 ?? payload?.r2;
      const nextStatus =
        r2Value != null && r2Value < 0 ? "Needs Review" : "Healthy";
      const nextDataset = payload?.dataset_source || file.name;
      const nextArtifact = payload?.artifact_path || model.artifact;

      setRecentlyTrainedIds((prev) => ({ ...prev, [targetId]: true }));
      if (nextStatus === "Healthy") {
        writeTrainedLock(targetId, {
          dataset: nextDataset,
          artifact: nextArtifact,
          lastTrained: trainedDate,
        });
      }

      setModels((current) =>
        current.map((m) =>
          m.id === targetId
            ? {
                ...m,
                status: nextStatus,
                drift: "Stable",
                errorRate: "N/A",
                accuracy: updatedAccuracy,
                macroF1: updatedMacroF1,
                dataset: nextDataset,
                artifact: nextArtifact,
                lastTrained: trainedDate,
              }
            : m
        )
      );

      const doneMsg = `${targetName} retrained with "${file.name}" (${updatedAccuracy}${
        updatedMacroF1 !== "N/A" ? ` · F1 ${updatedMacroF1}` : ""
      }).`;
      setRetrainingNotice(doneMsg);
      setStatusNotice(doneMsg);
      syncMonitoringFromDb(false);
    } catch (err) {
      const isTimeout = err?.name === "AbortError";
      const detail = isTimeout
        ? `Training timed out after ${Math.round(
            TRAIN_TIMEOUT_MS / 1000
          )}s. Check FastAPI worker logs.`
        : err?.message || "Dataset upload & training failed.";

      setModels((current) =>
        current.map((m) =>
          m.id === targetId ? { ...m, status: "Needs Review" } : m
        )
      );
      setRetrainingNotice(`Retraining failed: ${detail}`);
      setStatusNotice(`Retraining failed for ${targetName} (${detail}).`);
    } finally {
      clearTimeout(timeoutId);
      delete abortControllersRef.current[targetId];
      setPendingUploads((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
      setRetrainingIds((prev) => {
        const next = { ...prev };
        delete next[targetId];
        return next;
      });
    }
  };

  const confirmRetraining = async () => {
    if (!selectedModel) return;

    const targetId = selectedModel.id;
    const targetName = selectedModel.name;
    const previousStatus = selectedModel.status;
    const previousAccuracy = selectedModel.accuracy;
    const previousMacroF1 = selectedModel.macroF1;
    const backendCfg = MODEL_BACKEND_CONFIG[targetId];

    setShowRetrainingConfirm(false);

    if (!backendCfg?.trainEndpoint) {
      setRetrainingNotice(
        "Backend training endpoint is not configured for this model."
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
      const queryParam = backendCfg.queryParam;
      const trainUrl = queryParam
        ? `${API_BASE_URL}${backendCfg.trainEndpoint}?${queryParam}=${
            backendCfg.defaultTestSize ?? 0.2
          }`
        : `${API_BASE_URL}${backendCfg.trainEndpoint}`;

      const response = await adminFetch(trainUrl, {
        method: "POST",
        headers: { ...getAuthHeaders() },
        signal: controller.signal,
      });

      const payload = await response.json().catch(() => null);

      if (response.status === 403) {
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
        const rawDetail =
          payload?.detail || payload?.message || `HTTP ${response.status}`;
        const detail =
          typeof rawDetail === "string" ? rawDetail : JSON.stringify(rawDetail);
        throw new Error(detail);
      }

      let finalPayload = payload;
      if (payload?.status === "queued" || payload?.status === "running") {
        const runId = payload.training_run_id;
        if (!runId) throw new Error("Training was queued without a run ID.");
        const deadline = Date.now() + TRAIN_TIMEOUT_MS;
        let result = payload;
        while (
          ["queued", "running"].includes(result?.status) &&
          Date.now() < deadline
        ) {
          await new Promise((resolve) => setTimeout(resolve, 2000));
          const statusResponse = await adminFetch(
            `${API_BASE_URL}${
              backendCfg.statusEndpoint?.(runId) ||
              `/api/effort/train/${runId}`
            }`,
            { headers: { ...getAuthHeaders() }, signal: controller.signal }
          );
          const statusPayload = await statusResponse.json().catch(() => ({}));
          if (!statusResponse.ok) {
            throw new Error(
              statusPayload?.detail ||
                `Training status check failed (HTTP ${statusResponse.status}).`
            );
          }
          result = statusPayload;
        }
        if (["queued", "running"].includes(result?.status)) {
          throw new Error(
            `Training is still running after ${Math.round(
              TRAIN_TIMEOUT_MS / 60000
            )} minutes. Check the monitoring page for its run status.`
          );
        }
        if (result?.status !== "completed" && result?.status !== "trained") {
          throw new Error(result?.error || "Backend training failed.");
        }
        finalPayload = result;
      }

      const trainedDate = finalPayload?.last_trained || formatTodayDate();
      const updatedAccuracy = extractAccuracyFromPayload(
        finalPayload,
        previousAccuracy
      );
      const updatedMacroF1 = formatMacroF1(
        finalPayload?.macro_f1 ?? finalPayload?.metrics?.macro_f1,
        previousMacroF1
      );
      const r2Value = finalPayload?.metrics?.r2 ?? finalPayload?.r2;
      const nextStatus =
        r2Value != null && r2Value < 0 ? "Needs Review" : "Healthy";
      const nextDataset = finalPayload?.dataset_source || selectedModel.dataset;
      const nextArtifact = finalPayload?.artifact_path || selectedModel.artifact;

      setRecentlyTrainedIds((prev) => ({ ...prev, [targetId]: true }));
      if (nextStatus === "Healthy") {
        writeTrainedLock(targetId, {
          dataset: nextDataset,
          artifact: nextArtifact,
          lastTrained: trainedDate,
        });
      }

      setModels((current) =>
        current.map((model) =>
          model.id === targetId
            ? {
                ...model,
                status: nextStatus,
                drift: "Stable",
                errorRate: "N/A",
                accuracy: updatedAccuracy,
                macroF1: updatedMacroF1,
                dataset: nextDataset,
                artifact: nextArtifact,
                lastTrained: trainedDate,
              }
            : model
        )
      );

      setRetrainingNotice(
        `${targetName} completed (${updatedAccuracy}${
          updatedMacroF1 !== "N/A" ? ` · F1 ${updatedMacroF1}` : ""
        }) on ${trainedDate}.`
      );
      setStatusNotice(
        r2Value != null && r2Value < 0
          ? `Retraining completed for ${targetName} with low R² (${updatedAccuracy}).`
          : `Retraining completed for ${targetName} (${updatedAccuracy}).`
      );
      syncMonitoringFromDb(false);
    } catch (err) {
      const isTimeout = err?.name === "AbortError";
      const detail = isTimeout
        ? `Training timed out after ${Math.round(
            TRAIN_TIMEOUT_MS / 1000
          )}s. Check FastAPI worker logs.`
        : err?.message || "Backend training request failed.";

      setModels((current) =>
        current.map((model) =>
          model.id === targetId ? { ...model, status: "Needs Review" } : model
        )
      );
      setRetrainingNotice(
        `Retraining failed: ${detail} — select a .csv dataset file to retrain.`
      );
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

  const effortMae = Number(effortTraining?.mae_hours);
  const effortBaselineMae = Number(effortTraining?.baseline_mae_hours);
  const hasEffortComparison =
    Number.isFinite(effortMae) && Number.isFinite(effortBaselineMae);
  const isEffortAboveBaseline =
    hasEffortComparison && effortMae > effortBaselineMae + 0.01;
  const isEffortTiedWithBaseline =
    hasEffortComparison &&
    !isEffortAboveBaseline &&
    Math.abs(effortMae - effortBaselineMae) <= 0.01;

  return (
    <div className="admin-models">
      {models.map((model) => (
        <input
          key={model.id}
          type="file"
          accept=".csv"
          ref={(el) => {
            fileInputRefs.current[model.id] = el;
          }}
          style={{ display: "none" }}
          onChange={(event) => handleDatasetSelected(model, event)}
        />
      ))}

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

      <section className="admin-dashboard pw-admin-summary" aria-label="Summary">
        <div className="admin-stat-grid">
          <div className="admin-stat-card admin-anim-card accent-indigo" style={{ "--delay": "0ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><BarChart3 size={19} /></div>
              <span className="admin-stat-label">TOTAL MODELS</span>
            </div>
            <div className="admin-stat-value">{models.length}</div>
            <div className="admin-stat-footer">Currently registered</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-teal" style={{ "--delay": "45ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><CheckCircle2 size={19} /></div>
              <span className="admin-stat-label">HEALTHY MODELS</span>
            </div>
            <div className="admin-stat-value">{healthyModels}</div>
            <div className="admin-stat-footer">Operating normally</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-amber" style={{ "--delay": "90ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><Activity size={19} /></div>
              <span className="admin-stat-label">UNDER MONITORING</span>
            </div>
            <div className="admin-stat-value">{monitoringModels}</div>
            <div className="admin-stat-footer">Awaiting training / runs</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-rose" style={{ "--delay": "135ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><AlertTriangle size={19} /></div>
              <span className="admin-stat-label">NEEDS REVIEW</span>
            </div>
            <div className="admin-stat-value">{reviewModels}</div>
            <div className="admin-stat-footer">Attention required</div>
          </div>
        </div>
      </section>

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
              <span>Average Accuracy (%)</span>
              <Gauge size={18} />
            </div>
            <strong>
              {averageAccuracyPct != null
                ? `${averageAccuracyPct.toFixed(1)}%`
                : "N/A"}
            </strong>
            <div className="admin-model-progress">
              <span
                style={{
                  width: `${
                    averageAccuracyPct != null
                      ? Math.min(Math.max(averageAccuracyPct, 0), 100)
                      : 0
                  }%`,
                }}
              />
            </div>
            <small>
              {pctModelsWithAccuracy.length} of {models.length} % models (R²
              shown per model)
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
            <strong>
              {activeModelsWithPredictions.length
                ? `${averageLatency.toFixed(0)} ms`
                : "N/A"}
            </strong>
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
            <strong>
              {activeModelsWithPredictions.length
                ? `${averageErrorRate.toFixed(1)}%`
                : "N/A"}
            </strong>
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
                <p>
                  Classification accuracy or regression R² reported by each model
                </p>
              </div>
              <BarChart3 size={18} />
            </div>

            <div className="admin-models-bar-chart">
              {accuracyChartModels.map((model) => {
                const isRetrainingNow = Boolean(retrainingIds[model.id]);
                const parsed = !isRetrainingNow
                  ? parseScore(model.accuracy)
                  : null;
                const pctWidth = parsed
                  ? parsed.isPercent
                    ? Math.min(100, Math.max(0, parsed.value))
                    : Math.min(100, Math.max(0, parsed.value * 100))
                  : 0;
                const isNegative = parsed != null && parsed.value < 0;
                const isCostModel = Number(model.id) === 5;
                const labelText = isRetrainingNow
                  ? "Retraining..."
                  : parsed != null
                  ? model.accuracy
                  : isCostModel
                  ? "Live only (PKR)"
                  : "No evaluation yet";

                return (
                  <div className="admin-models-bar-row" key={model.id}>
                    <span title={model.name}>{model.name}</span>
                    <div
                      className={`admin-models-bar-track ${
                        parsed != null && parsed.value <= 0
                          ? "is-nonpositive"
                          : ""
                      }`}
                      title={
                        parsed != null
                          ? `Reported score: ${model.accuracy}`
                          : isCostModel
                          ? "Live PKR inference active; offline evaluation run pending"
                          : "No evaluation yet"
                      }
                    >
                      <i aria-hidden="true" />
                      <span style={{ width: `${pctWidth}%` }} />
                    </div>
                    <strong className={isNegative ? "is-negative-score" : ""}>
                      {isNegative ? "↓ " : ""}
                      {labelText}
                    </strong>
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

        <div className="admin-models-chart-grid admin-models-live-charts">
          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Effort error versus baseline</h3>
                <p>Latest evaluated effort run, from PostgreSQL training history</p>
              </div>
              <BarChart3 size={18} />
            </div>
            {effortTraining?.mae_hours != null ? (
              <>
                <div className="admin-models-error-comparison">
                  {["mae_hours", "baseline_mae_hours", "rmse_hours"].map(
                    (key) => {
                      const value = effortTraining[key];
                      const ceiling = Math.max(
                        Number(effortTraining.mae_hours) || 0,
                        Number(effortTraining.baseline_mae_hours) || 0,
                        Number(effortTraining.rmse_hours) || 0,
                        1
                      );
                      return (
                        <div className="admin-models-error-row" key={key}>
                          <span>
                            {key === "mae_hours"
                              ? "Model MAE"
                              : key === "baseline_mae_hours"
                              ? "Baseline MAE"
                              : "Model RMSE"}
                          </span>
                          <div className="admin-models-bar-track">
                            <span
                              style={{
                                width: `${
                                  value == null
                                    ? 0
                                    : (Number(value) / ceiling) * 100
                                }%`,
                              }}
                            />
                          </div>
                          <strong>
                            {value == null
                              ? "N/A"
                              : `${Number(value).toFixed(2)} h`}
                          </strong>
                        </div>
                      );
                    }
                  )}
                </div>
                {isEffortAboveBaseline && (
                  <p className="admin-models-hint-text">
                    Latest upload run is valid, though MAE is slightly above the
                    median baseline — multi-project data recommended.
                  </p>
                )}
                {isEffortTiedWithBaseline && (
                  <p className="admin-models-hint-text">
                    Model MAE matches the median baseline (
                    {effortMae.toFixed(2)} h) on current single-project data.
                  </p>
                )}
              </>
            ) : (
              <p className="admin-models-empty">
                No evaluated effort run is available yet.
              </p>
            )}
          </div>

          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Live telemetry trend</h3>
                <p>Recent inference latency and error events from PostgreSQL</p>
              </div>
              <Activity size={18} />
            </div>
            {telemetryTrend.count ? (
              <div className="admin-models-trend-chart">
                <svg
                  viewBox="0 0 100 42"
                  role="img"
                  aria-label="Recent latency and inference errors"
                >
                  <line x1="0" y1="36" x2="100" y2="36" />
                  <polyline
                    className="latency-line"
                    points={telemetryTrend.latency}
                  />
                  <polyline
                    className="error-line"
                    points={telemetryTrend.errors}
                  />
                </svg>
                <div>
                  <span>Latency</span>
                  <span>Errors</span>
                  <small>{telemetryTrend.count} recent inference events</small>
                </div>
              </div>
            ) : (
              <div className="admin-models-trend-empty">
                <svg viewBox="0 0 100 42" aria-hidden="true">
                  <line x1="0" y1="36" x2="100" y2="36" />
                </svg>
                <span>No recent inference telemetry</span>
              </div>
            )}
          </div>
        </div>

        <div className="admin-models-run-history">
          <div className="admin-models-section-heading">
            <div>
              <span className="admin-models-section-label">TRAINING AUDIT</span>
              <h2>Recent training runs</h2>
            </div>
            <span>{uniqueTrainingRuns.length} database records</span>
          </div>
          {uniqueTrainingRuns.length ? (
            <div className="admin-models-run-strip">
              {uniqueTrainingRuns.slice(0, 8).map((run) => (
                <article
                  className={`admin-models-run-card status-${String(
                    run.status
                  ).toLowerCase()}`}
                  key={run.id}
                  title={run.error_message || run.artifact_path || ""}
                >
                  <div>
                    <strong>Run #{run.id}</strong>
                    <span
                      className={`admin-models-run-status ${String(
                        run.status
                      ).toLowerCase()}`}
                    >
                      {run.quality_status === "completed_low_r2"
                        ? "Completed · Low R²"
                        : run.status}
                    </span>
                  </div>
                  <p>{run.model_name}</p>
                  <small>
                    {run.dataset_source ? (
                      <>
                        {renderDatasetBadge(run.dataset_source)} ·{" "}
                      </>
                    ) : null}
                    {run.trained_at
                      ? new Date(run.trained_at).toLocaleString()
                      : "Time unavailable"}
                  </small>
                  <div className="admin-models-run-values">
                    <span>
                      MAE{" "}
                      {run.mae_hours == null
                        ? "N/A"
                        : `${Number(run.mae_hours).toFixed(2)} h`}
                    </span>
                    <span>
                      R² {run.r2 == null ? "N/A" : Number(run.r2).toFixed(3)}
                    </span>
                  </div>
                  {(run.accuracy_pct != null || run.macro_f1 != null) && (
                    <div className="admin-models-run-values">
                      <span>
                        Acc{" "}
                        {run.accuracy_pct == null
                          ? "N/A"
                          : `${Number(run.accuracy_pct).toFixed(2)}%`}
                      </span>
                      <span>
                        F1{" "}
                        {run.macro_f1 == null
                          ? "N/A"
                          : formatMacroF1(run.macro_f1)}
                      </span>
                    </div>
                  )}
                  {run.error_message && (
                    <details>
                      <summary>Backend error</summary>
                      <p>{run.error_message}</p>
                    </details>
                  )}
                </article>
              ))}
            </div>
          ) : (
            <p className="admin-models-empty">
              No training runs recorded in PostgreSQL.
            </p>
          )}
        </div>
      </section>

      <section className="admin-models-table-section">
        <div className="admin-models-section-heading">
          <div>
            <span className="admin-models-section-label">REGISTERED MODELS</span>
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
                placeholder="Search model, dataset, or algorithm..."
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
                <th>Macro F1</th>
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
              {paginatedModels.map((model) => {
                const requiresDataset = needsDatasetForModel(model);
                const isBusy = Boolean(retrainingIds[model.id]);
                const uploadCfg = MODEL_BACKEND_CONFIG[model.id];
                const isCostModel = Number(model.id) === 5;
                const accuracyLabel = isBusy
                  ? "Retraining..."
                  : model.accuracy !== "N/A"
                  ? model.accuracy
                  : isCostModel
                  ? "Live only"
                  : "No eval";

                return (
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
                          <span>
                            {model.version} · {renderDatasetBadge(model.dataset)}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="admin-model-type">{model.type}</span>
                    </td>

                    <td>{model.algorithm}</td>

                    <td>
                      <strong
                        className="admin-model-metric"
                        title={
                          isCostModel && model.accuracy === "N/A"
                            ? "Live PKR inference active; offline evaluation run pending"
                            : undefined
                        }
                      >
                        {accuracyLabel}
                      </strong>
                    </td>

                    <td>
                      <strong className="admin-model-metric">
                        {model.macroF1}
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
                      <div className="admin-model-actions">
                        <button
                          type="button"
                          className="admin-model-view-btn"
                          onClick={() => openModel(model)}
                        >
                          <Eye size={14} />
                          Inspect
                        </button>

                        {requiresDataset && (
                          <button
                            type="button"
                            className="admin-model-upload-btn"
                            onClick={() => triggerDatasetPicker(model.id)}
                            disabled={isBusy || !uploadCfg?.uploadTrainEndpoint}
                            title={
                              pendingUploads[model.id]
                                ? `Uploading ${pendingUploads[model.id]}`
                                : "Upload .csv dataset & retrain"
                            }
                          >
                            <Upload size={14} />
                            {isBusy ? "Training..." : "Upload CSV"}
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {paginatedModels.length === 0 && (
                <tr>
                  <td colSpan={12} className="admin-models-empty-row">
                    No models match the current search or status filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {totalPages > 1 && (
          <div className="admin-models-pagination">
            <span>
              Page {safeCurrentPage} of {totalPages}
            </span>
            <div>
              <button
                type="button"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={safeCurrentPage <= 1}
                aria-label="Previous page"
              >
                <ChevronLeft size={16} />
              </button>
              <button
                type="button"
                onClick={() =>
                  setCurrentPage((p) => Math.min(totalPages, p + 1))
                }
                disabled={safeCurrentPage >= totalPages}
                aria-label="Next page"
              >
                <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}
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
                <span className="admin-models-section-label">
                  {selectedModel.version}
                </span>
                <h2 id="admin-models-modal-title">{selectedModel.name}</h2>
                <p>{selectedModel.type}</p>
              </div>
              <button
                type="button"
                className="admin-models-modal-close"
                onClick={closeModel}
                aria-label="Close modal"
                disabled={showRetrainingConfirm}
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
                      : selectedModel.accuracy !== "N/A"
                      ? selectedModel.accuracy
                      : Number(selectedModel.id) === 5
                      ? "Live only (PKR)"
                      : "No evaluation yet"}
                  </strong>
                </div>
                <div>
                  <span>Macro F1</span>
                  <strong>{selectedModel.macroF1}</strong>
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
                  <strong title={selectedModel.dataset}>
                    {selectedModel.dataset}
                  </strong>
                </div>
                <div>
                  <span>Artifact</span>
                  <strong title={selectedModel.artifact}>
                    {selectedModel.artifact}
                  </strong>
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
                        Show Only High / Critical Risk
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
                      .filter((log) => {
                        if (!highRiskOnly) return true;
                        const summary = String(
                          log.prediction_summary || ""
                        ).toLowerCase();
                        return (
                          summary.includes("high") ||
                          summary.includes("critical")
                        );
                      })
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

              {selectedModelNeedsDataset && (
                <div className="admin-model-review-warning">
                  <AlertTriangle size={18} />
                  <div>
                    <strong>Dataset retrain recommended</strong>
                    <p>
                      Model is not Healthy ({selectedModel.status}). Select a
                      .csv dataset file to upload and retrain.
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

              {selectedModelNeedsDataset ? (
                <button
                  type="button"
                  className="admin-models-modal-primary"
                  onClick={() => triggerDatasetPicker(selectedModel.id)}
                  disabled={
                    isSelectedRetraining ||
                    !selectedModelConfig?.uploadTrainEndpoint
                  }
                >
                  <Upload size={15} />
                  {isSelectedRetraining
                    ? "Retraining..."
                    : selectedModelConfig?.uploadLabel ||
                      "Select Dataset & Train"}
                </button>
              ) : (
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
                    : selectedModelConfig?.actionLabel || "Retrain Model"}
                </button>
              )}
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
                <span className="admin-models-section-label">MODEL ANALYSIS</span>
                <h2 id="admin-models-comparison-title">Model comparison</h2>
                <p>Comparing {comparisonModels.length} models</p>
              </div>
              <button
                type="button"
                className="admin-models-modal-close"
                onClick={() => setShowComparison(false)}
                aria-label="Close comparison"
              >
                <X size={18} />
              </button>
            </div>

            <div className="admin-models-modal-body">
              <div className="admin-models-table-wrapper">
                <table className="admin-models-table">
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
                      ["Algorithm", "algorithm"],
                      ["Dataset", "dataset"],
                      ["Status", "status"],
                      ["Accuracy / R²", "accuracy"],
                      ["Macro F1", "macroF1"],
                      ["Confidence", "confidence"],
                      ["Latency", "latency"],
                      ["Error Rate", "errorRate"],
                      ["Drift", "drift"],
                      ["Last Trained", "lastTrained"],
                      ["Predictions", "predictions"],
                    ].map(([label, key]) => (
                      <tr key={key}>
                        <td>
                          <strong>{label}</strong>
                        </td>
                        {comparisonModels.map((model) => (
                          <td key={model.id}>
                            {key === "dataset"
                              ? renderDatasetBadge(model[key])
                              : model[key]}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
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
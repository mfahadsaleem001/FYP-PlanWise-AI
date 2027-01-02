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

const MODEL_BACKEND_CONFIG = {
  1: {
    trainEndpoint: "/api/effort/train",
    statusEndpoint: (runId) => "/api/effort/train/" + runId,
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
    drift: "N/A",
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
    drift: "N/A",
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
    drift: "N/A",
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
    drift: "N/A",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "risk_training_records (4,000 rows)",
    artifact: "risk_full_pipeline.joblib",
    description:
      "Risk classifications use formula-generated labels. The score supports planning and is not a calibrated incident probability.",
  },
  {
    id: 5,
    name: "Cost Estimation Model",
    version: "cost_estimator_hgb",
    type: "Regression + PKR Breakdown",
    target: "Total Cost (PKR), Rate/hr & task-based allocation",
    scopeBucket: "Small (1.0x) · Medium (1.4x) · Large (1.9x)",
    algorithm: "HistGradientBoostingRegressor",
    status: "Monitoring",
    accuracy: "N/A",
    macroF1: "N/A",
    confidence: "N/A",
    latency: "N/A",
    errorRate: "N/A",
    drift: "N/A",
    lastTrained: "Not trained yet",
    predictions: "0",
    dataset: "cost_training_records (4,000 rows)",
    artifact: "cost_estimator",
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

const runState = (run) => String(run?.status || "").trim().toLowerCase();
const isTraining = (run) => ["queued", "running", "pending", "in_progress", "retraining"].includes(runState(run));
const isComplete = (run) => ["completed", "trained"].includes(runState(run));
const isFailed = (run) => ["failed", "error", "cancelled", "canceled"].includes(runState(run));
const lowScore = (run) => run?.quality_status === "completed_low_r2" || Number(run?.r2) < 0;

function runModelId(run) {
  if (Number(run.model_id)) return Number(run.model_id);
  const name = String(run.model_name || "").toLowerCase();
  if (/semantic|mini[_ ]?lm.*ridge/.test(name)) return 2;
  if (/task_scope|complexity|scope_classifier/.test(name)) return 3;
  if (/risk/.test(name)) return 4;
  if (/cost/.test(name)) return 5;
  if (/word_(char_)?ridge|effort/.test(name)) return 1;
  return null;
}

function newestRuns(rows) {
  return [...rows].sort((a,b) => Number(b.id || 0) - Number(a.id || 0) ||
    Date.parse(b.trained_at || 0) - Date.parse(a.trained_at || 0));
}

function normalizeRun(payload, modelId, fallback = {}) {
  const metrics = { ...payload.training_result, ...payload.metrics };
  const row = { ...fallback, ...payload, ...metrics };
  return {
    ...row, model_id: modelId,
    id: payload.training_run_id ?? payload.id ?? fallback.id,
    model_name: payload.model_name || fallback.model_name || BASE_MODEL_REGISTRY.find(m => m.id === modelId)?.name,
    trained_at: payload.trained_at || payload.last_trained || fallback.trained_at,
    error_message: payload.error_message || payload.error || null,
    dataset_rows: payload.dataset_rows ?? payload.split?.dataset_rows ?? payload.records_loaded ?? fallback.dataset_rows,
    r2: metrics.r2 ?? payload.r2 ?? metrics.r2_score ?? payload.r2_score ?? null,
    accuracy_pct: metrics.accuracy_pct ?? payload.accuracy_pct ?? null,
    macro_f1: metrics.macro_f1 ?? payload.macro_f1 ?? null,
  };
}

function applyRun(model, run) {
  if (isTraining(run)) return { ...model, status: "Retraining", accuracy: "N/A", macroF1: "N/A" };
  if (!isComplete(run)) return { ...model, status: isFailed(run) ? "Needs Review" : "Monitoring", accuracy: "N/A", macroF1: "N/A" };
  const accuracy = run.accuracy_pct != null ? Number(run.accuracy_pct).toFixed(2) + "%"
    : run.r2 != null ? Number(run.r2).toFixed(3) + " R²" : formatAccuracy(run.accuracy);
  return {
    ...model,
    status: lowScore(run) ? "Needs Review" : "Monitoring",
    algorithm: run.model_type || model.algorithm,
    accuracy: model.id === 4 && accuracy !== "N/A" ? accuracy + " rule agreement" : accuracy,
    macroF1: formatMacroF1(run.macro_f1),
    dataset: run.dataset_source ? run.dataset_source + (run.dataset_rows ? " (" + Number(run.dataset_rows).toLocaleString() + " rows)" : "") : model.dataset,
    artifact: run.artifact_path || model.artifact,
    lastTrained: run.trained_at ? new Date(run.trained_at).toLocaleDateString() : model.lastTrained,
  };
}

function TrainingAudit({ runs, synced }) {
  const [pageIndex,setPageIndex]=useState(0);
  const pages=Math.max(1,Math.ceil(runs.length/5));
  const current=Math.min(pageIndex,pages-1);
  const latest=runs.slice(current*5,current*5+5);
  return (
    <section className="pw-audit" aria-labelledby="audit-title">
      <header>
        <div><span className="admin-models-section-label">TRAINING AUDIT</span>
          <h2 id="audit-title">Recent training runs</h2>
        </div>
        <span>{runs.length} runs</span>
      </header>
      {!latest.length ? <p>{synced ? "No training runs yet." : "Training history unavailable."}</p> : (
        <div className="pw-audit-list">
          <div className="pw-audit-row pw-audit-head" aria-hidden="true">
            <span>Run</span><span>Model &amp; dataset</span><span>Run status</span><span>Evaluation</span><span>Recorded</span>
          </div>
          {latest.map(run => {
            const busy = isTraining(run);
            const failed = isFailed(run);
            const low = isComplete(run) && lowScore(run);
            const tone = busy ? "busy" : failed ? "failed" : low ? "review" : isComplete(run) ? "done" : "unknown";
            const label = busy ? "Retraining" : failed ? "Failed" : low ? "Low R²" : isComplete(run) ? "Completed" : run.status || "Unknown";
            const Icon = busy ? RefreshCw : failed || low ? AlertTriangle : isComplete(run) ? CheckCircle2 : Clock3;
            const metrics = isComplete(run) ? [
              run.accuracy_pct != null && [runModelId(run) === 4 ? "Rule agreement" : "Accuracy", Number(run.accuracy_pct).toFixed(2) + "%"],
              run.macro_f1 != null && ["Macro F1", formatMacroF1(run.macro_f1) + "%"],
              run.r2 != null && ["R²", Number(run.r2).toFixed(3)],
              run.mae_hours != null && ["MAE", runModelId(run)===5 ? "PKR "+Math.round(run.mae_hours).toLocaleString() : Number(run.mae_hours).toFixed(1)+" h"],
            ].filter(Boolean) : [];
            const model = BASE_MODEL_REGISTRY.find(m => m.id === runModelId(run));
            const date = new Date(run.trained_at);
            return (
              <article key={run.id ?? run.model_name + run.trained_at} className="pw-audit-row">
                <strong>#{run.id ?? "—"}</strong>
                <div className="pw-audit-name"><strong>{model?.name || run.model_name}</strong>
                  <small title={run.dataset_source}>{run.dataset_source ? formatDatasetLabel(run.dataset_source) : "Dataset not reported"}</small>
                </div>
                <span className={"pw-audit-chip " + tone}><Icon size={13} />{label}</span>
                <div className="pw-audit-metrics">
                  {metrics.length ? metrics.map(([key,value]) => <span key={key}>{key} <b>{value}</b></span>) : busy ? "Pending" : "—"}
                </div>
                <time>{run.trained_at && Number.isFinite(date.getTime()) ? date.toLocaleString("en-GB",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"}) : "—"}</time>
                {run.error_message && <details><summary>Run error</summary><p>{run.error_message}</p></details>}
              </article>
            );
          })}
        </div>
      )}
      {pages>1&&<nav className="pw-audit-pages" aria-label="Training history pages">
        <button disabled={!current} onClick={()=>setPageIndex(current-1)}>Previous</button>
        <span aria-live="polite">Page {current+1} of {pages}</span>
        <button disabled={current===pages-1} onClick={()=>setPageIndex(current+1)}>Next</button>
      </nav>}
    </section>
  );
}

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
  const [external,setExternal]=useState(null);
  const [classifiers,setClassifiers]=useState({});
  const [holdout,setHoldout]=useState({});
  const [delivery,setDelivery]=useState(null);
  const [models, setModels] = useState(BASE_MODEL_REGISTRY);
  const [recentLogs, setRecentLogs] = useState([]);
  const [trainingRuns, setTrainingRuns] = useState([]);
  const [dbSynced, setDbSynced] = useState(false);
  const [checks,setChecks]=useState(null);
  const passing = models.filter(m=>checks?.[m.id] === true);
  const runtimeReady=dbSynced && checks!=null;
  const effortScores=[holdout[1],holdout[2]].filter(v=>v && Number.isFinite(v.mae));

  const retrainingIds = useMemo(() => Object.fromEntries(
    models.filter(m => m.status === "Retraining").map(m => [m.id, true])
  ), [models]);
  const [pendingUploads, setPendingUploads] = useState({});
  const tracked = useRef({});
  const selectedIdRef = useRef(null);
  const syncVersion = useRef(0);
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

  useEffect(() => { selectedIdRef.current = selectedModelId; }, [selectedModelId]);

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

  const syncMonitoringFromDb = useCallback(async (showBanner = false, signal) => {
    const generation = ++syncVersion.current;
    try {
      const response = await adminFetch(API_BASE_URL + MONITORING_ENDPOINT + "?limit=100", {
        signal,
        headers: getAuthHeaders(),
      });
      if (!response.ok) throw new Error("Monitoring unavailable");
      const data = await response.json();
      if (signal?.aborted || generation !== syncVersion.current) return;
      setExternal(data.external_validation??null);
      setHoldout(data.regression_validation??{});
      setClassifiers(data.active_classifiers??{});
      setDelivery(data.delivery_validation??null);
      let runs = newestRuns(data.latest_training_runs || []);
      // An older monitoring snapshot must not supersede a newer run or a final response.
      for (const [key, local] of Object.entries(tracked.current)) {
        const id = Number(key);
        const latest = runs.find(r => runModelId(r) === id);
        const same = latest && Number(latest.id) === Number(local.id);
        if (latest && (Number(latest.id) > Number(local.id) ||
            (same && (isComplete(latest) || isFailed(latest))))) {
          delete tracked.current[key];
        } else if (local.id != null) {
          runs = runs.filter(r => String(r.id) !== String(local.id));
          runs.push(local);
        }
      }
      runs = newestRuns(runs);
      const byId = new Map((data.metrics_by_model || []).map(row => [Number(row.model_id), row]));
      const posting = { ...abortControllersRef.current };
      setModels(prev => prev.map(model => {
        if (posting[model.id]) return model;
        const live = byId.get(model.id);
        const run = runs.find(r => runModelId(r) === model.id);
        const count = Number(live?.total_predictions || 0);
        const rate = live?.error_rate_pct;
        const updated = {
          ...model,
          runtimeLogsOk: !count || count===live?.successful_predictions,
          predictions: count.toLocaleString(),
          confidence: count && live?.avg_confidence != null ? Number(live.avg_confidence).toFixed(1) + "%" : "N/A",
          latency: count && live?.avg_latency_ms != null ? Math.round(live.avg_latency_ms) + " ms" : "N/A",
          errorRate: count && rate != null ? Number(rate).toFixed(1) + "%" : "N/A",
          drift: live?.drift || model.drift,
        };
        if ([3,4].includes(model.id) && !isTraining(run)) {
          const active=data.active_classifiers?.[model.id];
          const entry=run?applyRun(updated,run):updated;
          return {...entry, accuracy:active?active.accuracy_pct.toFixed(2)+"%"+(model.id===4?" rule agreement":""):"N/A",
            dataset:active?.dataset_source?active.dataset_source+(active.dataset_rows?" ("+active.dataset_rows+" rows)":""):entry.dataset,
            macroF1:formatMacroF1(active?.macro_f1),status:!active || isFailed(run) || Number(rate)>15 ? "Needs Review"
              : model.id !== 4 && active.accuracy_pct>=75 && active.macro_f1!=null &&
                Number(active.macro_f1)>=(Number(active.macro_f1)<=1?0.75:75) &&
                count>0 && count===live?.successful_predictions &&
                ["N/A","Stable"].includes(updated.drift) ? "Healthy" : "Monitoring"};
        }
        if (isTraining(run) || isFailed(run)) return applyRun(updated,run);
        const entry=run?applyRun(updated,run):updated;
        const validation=data.regression_validation?.[model.id];
        const eligible=validation?.n>=(model.id===5?30:1) && validation.within25>=0.75 && validation.r2>0 && validation.invalid===0;
        if (validation?.r2 < 0 || entry.status==="Needs Review" || Number(rate)>15 || live?.status==="Needs Review")
          return {...entry,status:"Needs Review"};
        if (eligible && count>0 && count===live?.successful_predictions && ["N/A","Stable"].includes(updated.drift))
          return {...entry,status:"Healthy"};
        if (model.status === "Retraining") return updated;
        return { ...entry, status:"Monitoring" };
      }));
      setRecentLogs(data.recent_inference_logs || []);
      setTrainingRuns(runs);
      setDbSynced(true);
      adminFetch(API_BASE_URL + "/api/admin/models/runtime-checks", {signal,headers:getAuthHeaders()})
        .then(res=>res.ok?res.json():null).catch(()=>null).then(value=>{
          if (!signal?.aborted && generation===syncVersion.current) setChecks(value);
        });
      if (showBanner) setStatusNotice("Model metrics and training history refreshed.");
    } catch {
      if (signal?.aborted || generation !== syncVersion.current) return;
      setDbSynced(false);
      if (showBanner) setStatusNotice("Could not refresh monitoring data. Please try again.");
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void syncMonitoringFromDb(false, controller.signal);
    return () => controller.abort();
  }, [syncMonitoringFromDb]);

  // Resume monitoring after navigation as well as after either type of POST.
  const jobs = useMemo(() => BASE_MODEL_REGISTRY.flatMap(model => {
    const run = trainingRuns.find(row => runModelId(row) === model.id);
    return isTraining(run) ? [run] : [];
  }), [trainingRuns]);

  useEffect(() => {
    if (!jobs.length) return;
    const controller = new AbortController();
    const { signal } = controller;
    let timer;
    const poll = async () => {
      let changed = false;
      let retry = false;
      await Promise.all(jobs.map(async run => {
        const id = runModelId(run);
        const endpoint = MODEL_BACKEND_CONFIG[id]?.statusEndpoint;
        if (!endpoint || !run.id) { retry = true; return; }
        try {
          const response = await adminFetch(API_BASE_URL + endpoint(run.id), {
            headers: getAuthHeaders(), signal,
          });
          if (!response.ok) throw new Error("Status unavailable");
          const payload = await response.json();
          if (signal.aborted) return;
          if (Number(payload.training_run_id) !== Number(run.id) ||
              (payload.model_id != null && Number(payload.model_id) !== id)) throw new Error("Run mismatch");
          if (isTraining(payload)) return;
          if (!isComplete(payload) && !isFailed(payload)) throw new Error("Unknown status");
          const finished = normalizeRun(payload, id, run);
          tracked.current[id] = finished;
          syncVersion.current++;
          changed = true;
          setModels(prev => prev.map(m => m.id === id ? applyRun(m, finished) : m));
          setTrainingRuns(prev => prev.map(r => r.id === run.id ? finished : r));
          const label = BASE_MODEL_REGISTRY.find(m => m.id === id).name;
          const message = isFailed(finished) ? label + ": " + (finished.error_message || "Training failed.")
            : label + (lowScore(finished) ? " completed with low R². Needs review." : " retraining completed.");
          setStatusNotice(message);
          if (selectedIdRef.current === id) setRetrainingNotice(message);
        } catch {
          if (!signal.aborted) retry = true;
        }
      }));
      if (changed) { void syncMonitoringFromDb(); return; }
      if (signal.aborted) return;
      if (retry) {
        setStatusNotice("Checking training status again. Completion has not been confirmed.");
        void syncMonitoringFromDb();
      }
      timer = setTimeout(poll, retry ? 5000 : 2000);
    };
    timer = setTimeout(poll, 2000);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [jobs, syncMonitoringFromDb]);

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

  const activeScores = [classifiers[3]?.accuracy_pct].filter(Number.isFinite);
  const averageAccuracyPct = dbSynced && activeScores.length
    ? activeScores.reduce((a,b)=>a+b,0)/activeScores.length : null;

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


  function statusReason(model) {
    if (!dbSynced) return "Waiting for monitoring data.";
    if (model.status==="Retraining") return "Training is in progress.";
    if (!model.runtimeLogsOk && model.runtimeLogsOk !== undefined) return "Recorded inference errors. Review the activity log.";
    if (model.status==="Needs Review" && holdout[model.id]?.r2 < 0) {
      const v = holdout[model.id];
      return "Negative R²: squared error exceeded the test-mean reference. " +
        (100*v.within25).toFixed(1) + "% within ±25% of logged hours across " + v.n +
        " tasks. Required: 75%, positive R² and no invalid predictions.";
    }
    if (model.status==="Healthy") return "Validation and inference checks passed.";
    if (model.status==="Needs Review") return "Review the training history and inference errors.";
    if (model.id===5) {
      const v=holdout[5];
      if (!v || v.n<30) return (v?.n??0)+" of 30 comparable deliveries. At least 75% of model predictions must fall within 25% of final PKR costs. Rate-only quotes are excluded.";
      if (v.within25<0.75 || !(v.r2>0) || v.invalid) return (100*v.within25).toFixed(1)+"% within 25% of final cost. Minimum 75%, positive R² and valid predictions required.";
      return "Cost validation passed. Checking inference logs and drift alerts.";
    }
    if (model.id===4) return "Generated risk labels only. Rule agreement and macro F1 do not establish outcome accuracy. Validate against observed risks.";
    if (model.id===3) {
      const score=classifiers[model.id];
      if (!score || score.macro_f1==null) return "Waiting for accuracy and macro F1 scores.";
      const f1=Number(score.macro_f1);
      if (score.accuracy_pct<75 || (f1<=1?f1*100:f1)<75)
        return "Accuracy and macro F1 must both reach 75%. Current scores are "+score.accuracy_pct.toFixed(2)+"% and "+formatMacroF1(f1)+"%.";
    } else {
      const v=holdout[model.id];
      if (!v) return "This version has no matching effort validation.";
      if (v.within25<0.75 || v.r2<=0 || v.invalid)
        return (v.within25*100).toFixed(1)+"% of "+v.n+" test estimates were within 25% of logged hours. Required minimum 75%, positive R² and no invalid predictions.";
    }
    return "Waiting for successful inference logs with no errors or drift alerts.";
  }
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
        (run) => isComplete(run) && EFFORT_RUN_NAMES.has(run.model_name) && run.mae_hours != null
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

  const startTraining = async (model, file = null) => {
    const id = model.id;
    if (model.status === "Retraining" || abortControllersRef.current[id]) return;
    const cfg = MODEL_BACKEND_CONFIG[id];
    const endpoint = file ? cfg?.uploadTrainEndpoint : cfg?.trainEndpoint;
    if (!endpoint) return;
    const controller = new AbortController();
    abortControllersRef.current[id] = controller;
    syncVersion.current++;
    const timeout = setTimeout(() => controller.abort(), TRAIN_TIMEOUT_MS);
    const notice = message => {
      setStatusNotice(message);
      if (selectedIdRef.current === id) setRetrainingNotice(message);
    };
    if (file) setPendingUploads(prev => ({...prev, [id]: file.name}));
    setModels(prev => prev.map(m => m.id === id ? { ...m, status: "Retraining" } : m));
    notice("Retraining " + model.name + "…");
    try {
      const options = { method: "POST", headers: getAuthHeaders(), signal: controller.signal };
      let url = API_BASE_URL + endpoint;
      if (file) {
        const body = new FormData();
        body.append("file", file);
        if (cfg.queryParam) body.append(cfg.queryParam, String(cfg.defaultTestSize ?? 0.2));
        options.body = body;
      } else if (cfg.queryParam) {
        url += "?" + cfg.queryParam + "=" + (cfg.defaultTestSize ?? 0.2);
      }
      const response = await adminFetch(url, options);
      const payload = await response.json().catch(() => null);
      if (!response.ok) throw new Error(payload?.detail || "Training request failed (HTTP " + response.status + ").");
      if (!payload || (payload.model_id != null && Number(payload.model_id) !== id)) throw new Error("Could not verify the training response.");
      const run = normalizeRun(payload, id, {dataset_source:file?.name});
      if (isTraining(run) || (response.status === 202 && !isComplete(run) && !isFailed(run))) {
        if (!run.id || !cfg.statusEndpoint) throw new Error("Training status unavailable. Refresh metrics to check the run.");
        if (!isTraining(run)) run.status = "queued";
        tracked.current[id] = run;
        setTrainingRuns(prev => newestRuns([run, ...prev.filter(r => r.id !== run.id)]));
        notice(model.name + " · Retraining · Run #" + run.id);
        return;
      }
      if (!isComplete(run) && !isFailed(run)) throw new Error("Backend did not confirm training completion.");
      if (run.id) {
        tracked.current[id] = run;
        setTrainingRuns(prev => newestRuns([run, ...prev.filter(r => r.id !== run.id)]));
      }
      setModels(prev => prev.map(m => m.id === id ? applyRun(m, run) : m));
      notice(model.name + (isFailed(run) ? ": " + (run.error_message || "Training failed.") :
        lowScore(run) ? " completed with low R². Needs review." : " retraining completed."));
    } catch (error) {
      setModels(prev => prev.map(m => m.id === id ? {...model, status: "Monitoring"} : m));
      notice(error.name === "AbortError" ? "Request timed out. Checking the backend for the training result." : error.message);
    } finally {
      clearTimeout(timeout);
      delete abortControllersRef.current[id];
      setPendingUploads(prev => { const next = {...prev}; delete next[id]; return next; });
      void syncMonitoringFromDb();
    }
  };

  const handleDatasetSelected = (model, event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!file.name.toLowerCase().endsWith(".csv") ||
        (file.type && !["text/csv","application/csv","application/vnd.ms-excel","text/plain"].includes(file.type.toLowerCase()))) {
      setRetrainingNotice("Select a CSV dataset.");
      setStatusNotice("Select a CSV dataset.");
      return;
    }
    return startTraining(model, file);
  };

  const confirmRetraining = () => {
    setShowRetrainingConfirm(false);
    if (selectedModel) return startTraining(selectedModel);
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
            Check prediction service health, validation results and training history.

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

      <section className="admin-dashboard pw-admin-summary pw-model-summary" aria-label="Summary">
        <div className="admin-stat-grid">
          <div className="admin-stat-card admin-anim-card accent-indigo" style={{ "--delay": "0ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><BarChart3 size={19} /></div>
              <span className="admin-stat-label">TOTAL MODELS</span>
            </div>
            <div className="admin-stat-value">{models.length}</div>
            <div className="admin-stat-footer">2 classifiers · 3 regressors</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-teal">
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><Activity size={19}/></div>
              <span className="admin-stat-label">RUNTIME HEALTH</span>
            </div>
            <div className="admin-stat-value" data-runtime={runtimeReady?"ready":"waiting"}>{runtimeReady?passing.length+" / "+models.length:"—"}</div>
            <div className="admin-stat-footer">Live prediction probes passed</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-teal" style={{ "--delay": "45ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><CheckCircle2 size={19} /></div>
              <span className="admin-stat-label">QUALITY PASSED</span>
            </div>
            <div className="admin-stat-value">{healthyModels}</div>
            <div className="admin-stat-footer">Validation criteria met</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-amber" style={{ "--delay": "90ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><Activity size={19} /></div>
              <span className="admin-stat-label">QUALITY MONITORING</span>
            </div>
            <div className="admin-stat-value">{monitoringModels}</div>
            <div className="admin-stat-footer">See quality checks below</div>
          </div>
          <div className="admin-stat-card admin-anim-card accent-rose" style={{ "--delay": "135ms" }}>
            <div className="admin-stat-card-top">
              <div className="admin-stat-icon"><AlertTriangle size={19} /></div>
              <span className="admin-stat-label">NEEDS REVIEW</span>
            </div>
            <div className="admin-stat-value">{reviewModels}</div>
            <div className="admin-stat-footer">{models.filter(m => m.status === "Needs Review").map(m => m.name).join(", ") || "No open reviews"}</div>
          </div>
        </div>
      </section>

      <section className="admin-models-health">
        <div className="admin-models-section-heading">
          <div>
            <span className="admin-models-section-label">SYSTEM HEALTH</span>
            <h2>Model performance overview</h2>
            <p>Risk scores use planning rules. Risk model scores measure agreement with generated labels, not real-world outcomes.</p>
          </div>

          <div className="admin-models-health-status">
            <span className="admin-models-health-dot" />
            {dbSynced
              ? "Connected to PostgreSQL telemetry"
              : "Waiting for backend telemetry"}
          </div>
        </div>

        <div className="admin-models-health-grid pw-scores">
          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Scope accuracy</span>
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
              Held-out scope labels only
            </small>
          </div>
          <div className="admin-model-health-card pw-reg-card">
            <div className="admin-model-health-top"><span>Regression · effort MAE</span><BarChart3 size={18}/></div>
            <strong>{effortScores.length===2?(effortScores.reduce((sum,v)=>sum+v.mae,0)/2).toFixed(1)+" h":"—"}</strong>
            <div className="admin-model-progress" title="Share of effort predictions within 25% of actual hours">
              <span style={{width:(effortScores.length===2?50*(effortScores[0].within25+effortScores[1].within25):0)+"%"}}/>
            </div>
            <small>{effortScores.length===2?(50*(effortScores[0].within25+effortScores[1].within25)).toFixed(1)+"% within ±25% · 2 models":"Awaiting validation"}</small>

          </div>
          <div className="admin-model-health-card">
            <div className="admin-model-health-top">
              <span>Confidence ({activeModelsWithConfidence.length} {activeModelsWithConfidence.length===1?"model":"models"})</span>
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
            <small>Mean prediction confidence, not test accuracy</small>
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
            <small>Mean prediction confidence, not test accuracy</small>
          </div>
        </div>
</section>
<section className="pw-visuals" aria-label="Live performance charts">
          <div className="admin-models-chart-card">
            <div className="admin-models-chart-heading">
              <div>
                <h3>Prediction volume</h3>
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
                              : `${Number(value).toFixed(1)} h`}
                          </strong>
                        </div>
                      );
                    }
                  )}
                </div>
                {isEffortAboveBaseline && (
                  <p className="admin-models-hint-text">
                    The latest effort run has a higher mean absolute error than the median baseline.

                  </p>
                )}
                {isEffortTiedWithBaseline && (
                  <p className="admin-models-hint-text">
                    Model MAE matches the median baseline (
                    {effortMae.toFixed(1)} h) on current single-project data.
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
                <h3>Live trends</h3>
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
                    Quality
                  </SortableHeading>
                </th>
                <th>Actions</th>
              </tr>
            </thead>

            <tbody>
              {paginatedModels.map((model) => {

                const isBusy = Boolean(retrainingIds[model.id]);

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
                          <small className="pw-runtime-note">{!runtimeReady?"Runtime unchecked":passing.some(m=>m.id===model.id)?"Runtime check passed":checks[model.id]?"Check recent activity":"Runtime check failed"}</small>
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
                      <span title={statusReason(model)}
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
      <TrainingAudit runs={uniqueTrainingRuns} synced={dbSynced}/>
      <section className="pw-audit pw-validation" aria-labelledby="pw-check-title">
        <header><div><span className="admin-models-section-label">MODEL QUALITY</span>
          <h2 id="pw-check-title">Validation and benchmarks</h2></div>
          <span>{monitoringModels} under monitoring</span>
        </header>
        <div className="pw-validation-grid">
          {models.map(m=><article key={m.id}>
            <h3>{m.name}</h3>
            <strong className={"admin-model-status "+getStatusClass(m.status)}>{getStatusIcon(m.status,13)}{m.status}</strong>
            <p>{statusReason(m)}</p>
            {runtimeReady && checks[m.id] !== true && <strong>Live inference probe failed. Check the model service log.</strong>}
            {holdout[m.id]&&<small>MAE {m.id===5?"PKR ":""}{holdout[m.id].mae?.toFixed(m.id===5?0:1)??"Awaiting data"}{m.id===5?"":" h"} · R² {holdout[m.id].r2?.toFixed(3)??"—"}</small>}
          </article>)}
          <article className="pw-delivery-validation">
            <h3>Verified deliveries</h3>
            <strong>{delivery?.projects??"—"} comparable projects</strong>
            {delivery?.projects>0?<p>Mean absolute error · {delivery.effort_mae.toFixed(1)} h · {delivery.days_mae} days · PKR {delivery.cost_mae.toLocaleString("en-US",{maximumFractionDigits:0})}</p>:
              <p>Record final hours, working days and costs on accepted projects to compare with quotes.</p>}
            <small>{delivery?.risk_pairs?delivery.historical_risk_accuracy_pct.toFixed(2)+"% agreement with manually recorded outcomes across "+delivery.risk_pairs+" pairs":"Awaiting verified risk comparisons"}</small>
          </article>
        </div>
        {external&&<div className="pw-bench">
          <h3>External project benchmarks</h3>
          <p>Research results within ±25% of actual values. These are separate from live PKR quotes.</p>
          <div>{external.models.map(m=><article key={m.name}>
            <strong>{m.name}</strong><b>{m.within25}%</b>
            <progress value={m.within25} max="100" aria-label={m.name}/>
            <small>R² {m.r2} · MAE {m.mae.toLocaleString("en-US",{maximumFractionDigits:1})} · {m.n} projects</small>
          </article>)}</div>
          <p>SEERA · {external.organizations} organizations across five folds. Dutch ICT · test projects from {external.holdout_start} onwards.</p>
        </div>}
      </section>


























































































































































































      {showModelModal && selectedModel && (
        <div className="admin-models-modal-overlay" onClick={closeModel}>
          <div
            className="admin-models-modal pw-inspection"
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
              <div className="pw-inspection-state">
                <strong>{runtimeReady?(passing.some(m=>m.id===selectedModel.id)?"Runtime check passed":"Runtime check requires attention"):"Runtime check pending"} · Quality {selectedModel.status}</strong>
                <p className="pw-monitor-reason">{statusReason(selectedModel)}</p>
              </div>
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
                <span>Prediction quality</span>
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

              {selectedModelConfig?.uploadTrainEndpoint && (
                <button
                  type="button"
                  className="admin-models-modal-secondary pw-csv-btn"
                  onClick={() => triggerDatasetPicker(selectedModel.id)}
                  disabled={
                    isSelectedRetraining ||
                    !selectedModelConfig?.uploadTrainEndpoint
                  }
                >
                  <Upload size={15} />
                  {isSelectedRetraining
                    ? "Retraining..."
                    : pendingUploads[selectedModel.id] || "Train with CSV"}

                </button>
              )}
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
                    : "Retrain model"}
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

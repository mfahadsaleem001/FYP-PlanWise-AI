import { useEffect, useMemo, useState } from "react";
import {
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  FolderKanban,
  Layers,
  Search,
  ShieldCheck,
  X,
} from "lucide-react";

import "./Reports.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const INITIAL_REPORTS = [
  {
    id: "rpt-ai-lms",
    title: "AI Learning Platform - Project Report",
    formatHint: "3-Page PDF + Text Report",
    project: "AI Learning Platform",
    projectType: "AI / Machine Learning",
    type: "Complete Project Report",
    generatedDate: "Sep 10, 2026",
    status: "Generated",
    estimatedDuration: "18 Weeks",
    estimatedCost: "PKR 1,200,000",
    confidence: "89%",
    teamCount: 6,
    teamBreakdown: [
      "2 Backend & ML Engineers — Model serving APIs, data pipelines, auth & RBAC",
      "1 Frontend Developer — Interactive learning UI, dashboards & progress views",
      "1 UI/UX Designer — Learner journey wireframes, design tokens & accessibility",
      "1 Data Specialist — Historical dataset validation, cleaning & feature quality",
      "1 QA Engineer — Functional testing, API/ML integration & release sign-off",
    ],
    topRisks: [
      "ML Model Integration Complexity (Medium) — Define strict inference API contracts early",
      "Data Quality Risk (Medium) — Run automated validation & drift checks on training data",
      "Capacity Bottleneck on ML Pipeline (High) — Stagger sprint tasks & pair reviews",
    ],
    techStack: ["React.js", "FastAPI", "PostgreSQL", "PyTorch Inference", "JWT Auth"],
    milestones: [
      "Phase 1 (Weeks 1–3): Requirements lock, data audit & system architecture sign-off",
      "Phase 2 (Weeks 4–9): Core backend services, database schema & ML model pipeline",
      "Phase 3 (Weeks 10–15): Frontend modules, analytics dashboards & service integration",
      "Phase 4 (Weeks 16–18): Load/regression QA, security review & production launch",
    ],
    financialBreakdown: [
      "Engineering & ML Development (55%): PKR 660,000",
      "UI/UX Design & Product Architecture (15%): PKR 180,000",
      "QA, Testing & Deployment Hardening (15%): PKR 180,000",
      "Contingency & Risk Buffer (15%): PKR 180,000",
    ],
    devRequestStatus: "Approved for Planning Review — Pending Final Admin Assignment",
    summary:
      "Comprehensive project report covering ML estimation accuracy, resource allocation, risk mitigation matrix, system architecture, delivery phases, financial breakdown, and governance.",
  },
  {
    id: "rpt-ecom",
    title: "E-Commerce Marketplace - Estimation Report",
    formatHint: "3-Page PDF + Text Report",
    project: "E-Commerce Marketplace",
    projectType: "Web Application",
    type: "Estimation Report",
    generatedDate: "Sep 08, 2026",
    status: "Generated",
    estimatedDuration: "14 Weeks",
    estimatedCost: "PKR 850,000",
    confidence: "92%",
    teamCount: 5,
    teamBreakdown: [
      "2 Backend Developers — Catalog, order engine, checkout APIs & payment webhooks",
      "1 Frontend Developer — Storefront, search/filters, cart state & seller portal",
      "1 UI/UX Designer — Mobile-first shopping flow, product cards & design system",
      "1 QA Engineer — Checkout end-to-end tests, edge cases & release validation",
    ],
    topRisks: [
      "Requirement Changes (Medium) — Freeze core checkout & vendor scope before Sprint 2",
      "Insufficient Development Capacity (High) — Prioritize high-impact storefront flows",
      "Payment Gateway Sandbox Latency (Low) — Mock webhook retries in staging tests",
    ],
    techStack: ["React.js", "FastAPI", "PostgreSQL", "JWT Auth", "Payment Gateway"],
    milestones: [
      "Phase 1 (Weeks 1–2): Scope baseline, catalog schema & API contract review",
      "Phase 2 (Weeks 3–7): Storefront UI, search/cart & order management backend",
      "Phase 3 (Weeks 8–11): Checkout, notifications & seller/admin workflows",
      "Phase 4 (Weeks 12–14): Performance testing, UAT sign-off & production rollout",
    ],
    financialBreakdown: [
      "Backend & Frontend Build (58%): PKR 493,000",
      "UI/UX Design System (14%): PKR 119,000",
      "QA Automation & Security Checks (15%): PKR 127,500",
      "Contingency & Release Buffer (13%): PKR 110,500",
    ],
    devRequestStatus: "Pending Admin Resource Review",
    summary:
      "Detailed effort and cost estimation report breaking down sprint duration, team roles, checkout security, milestone targets, and budget allocation.",
  },
  {
    id: "rpt-health",
    title: "Healthcare Mobile App - Planning Report",
    formatHint: "3-Page PDF + Text Report",
    project: "Healthcare Mobile App",
    projectType: "Mobile Application",
    type: "Planning Report",
    generatedDate: "Sep 05, 2026",
    status: "Generated",
    estimatedDuration: "16 Weeks",
    estimatedCost: "PKR 1,050,000",
    confidence: "86%",
    teamCount: 5,
    teamBreakdown: [
      "2 Backend / API Engineers — Appointment scheduling, records API & encryption",
      "1 Frontend / Mobile Developer — Patient & clinician screens, reminders & sync",
      "1 UI/UX Designer — Accessible high-contrast flows & calm clinical interface",
      "1 QA Engineer — Workflow verification, permission checks & release QA",
    ],
    topRisks: [
      "Data Privacy & Access Controls (High) — Enforce strict role permissions & audit logs",
      "Schedule Shift on Booking Module (Medium) — Deliver scheduling in two increments",
      "Notification Delivery Delays (Low) — Add fallback alerts & status tracking",
    ],
    techStack: ["React", "FastAPI", "PostgreSQL", "JWT & RBAC", "Audit Logging"],
    milestones: [
      "Phase 1 (Weeks 1–3): Clinical workflows, compliance checklist & data model",
      "Phase 2 (Weeks 4–9): Appointment engine, user profiles & API endpoints",
      "Phase 3 (Weeks 10–13): Patient/doctor views, reminders & integration testing",
      "Phase 4 (Weeks 14–16): Security audit, UAT & staged production release",
    ],
    financialBreakdown: [
      "Application & API Engineering (56%): PKR 588,000",
      "Clinical UI/UX & Accessibility (15%): PKR 157,500",
      "Compliance, QA & Testing (16%): PKR 168,000",
      "Contingency Reserve (13%): PKR 136,500",
    ],
    devRequestStatus: "Draft — Ready for Development Request Submission",
    summary:
      "Execution and resource planning report outlining phased delivery windows, UX accessibility, data privacy guardrails, and budget distribution.",
  },
  {
    id: "rpt-portal",
    title: "Company Management Portal - Project Report",
    formatHint: "3-Page PDF + Text Report",
    project: "Company Management Portal",
    projectType: "Enterprise Web System",
    type: "Complete Project Report",
    generatedDate: "Sep 02, 2026",
    status: "Generated",
    estimatedDuration: "12 Weeks",
    estimatedCost: "PKR 720,000",
    confidence: "90%",
    teamCount: 4,
    teamBreakdown: [
      "2 Backend Developers — RBAC policies, reporting APIs & database transactions",
      "1 Frontend Developer — Admin/HR tables, filters, forms & report views",
      "1 QA Engineer — Role permission matrix testing & regression verification",
    ],
    topRisks: [
      "Role Permission Overlap (Medium) — Centralize RBAC checks across endpoints",
      "Legacy Spreadsheet Import (Low) — Validate CSV schemas before import commit",
      "Report Query Slowdown (Low) — Add proper indexes on PostgreSQL tables",
    ],
    techStack: ["React.js", "FastAPI", "PostgreSQL", "RBAC JWT Auth"],
    milestones: [
      "Phase 1 (Weeks 1–2): RBAC matrix, database schema & module specifications",
      "Phase 2 (Weeks 3–7): Core portal modules, CRUD APIs & reporting views",
      "Phase 3 (Weeks 8–10): Admin controls, export workflows & integration tests",
      "Phase 4 (Weeks 11–12): Final UAT sign-off, migration & deployment",
    ],
    financialBreakdown: [
      "Core System Engineering (57%): PKR 410,400",
      "Interface & Reporting Views (14%): PKR 100,800",
      "QA & Permission Verification (16%): PKR 115,200",
      "Contingency Buffer (13%): PKR 93,600",
    ],
    devRequestStatus: "Completed & Archived in Workspace",
    summary:
      "Comprehensive project summary covering internal operations modules, RBAC architecture, team sizing, 12-week timeline, and financial baseline.",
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

function sanitizePdfText(input) {
  return String(input ?? "")
    .replace(/—/g, "-")
    .replace(/–/g, "-")
    .replace(/•/g, "*")
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrapPdfLine(text, maxChars = 86) {
  const clean = String(text ?? "").trim();
  if (!clean) return [""];
  const words = clean.split(/\s+/);
  const lines = [];
  let current = "";

  for (const word of words) {
    if (!current) {
      current = word;
    } else if ((current + " " + word).length <= maxChars) {
      current += " " + word;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

function generateThreePagePdfBlob(report) {
  const PAGE_W = 595.28;
  const PAGE_H = 841.89;
  const MARGIN_X = 42;
  const CONTENT_W = PAGE_W - MARGIN_X * 2;

  const pages = [[], [], []];

  const addBanner = (pageIdx, kicker, title, subtitle) => {
    const ops = pages[pageIdx];
    ops.push(`0.478 0.110 0.204 rg`);
    ops.push(`${MARGIN_X} ${PAGE_H - 122} ${CONTENT_W} 82 re f`);
    ops.push(`0.722 0.231 0.369 rg`);
    ops.push(`${MARGIN_X} ${PAGE_H - 126} ${CONTENT_W} 4 re f`);

    ops.push(
      `BT /F2 8.5 Tf 1 0.85 0.89 rg ${MARGIN_X + 16} ${PAGE_H - 60} Td (${sanitizePdfText(kicker)}) Tj ET`
    );
    ops.push(
      `BT /F2 16 Tf 1 1 1 rg ${MARGIN_X + 16} ${PAGE_H - 82} Td (${sanitizePdfText(title)}) Tj ET`
    );
    ops.push(
      `BT /F1 9.5 Tf 0.96 0.90 0.92 rg ${MARGIN_X + 16} ${PAGE_H - 102} Td (${sanitizePdfText(subtitle)}) Tj ET`
    );
  };

  const addSectionHeader = (pageIdx, yTop, label) => {
    const ops = pages[pageIdx];
    ops.push(`0.976 0.945 0.953 rg`);
    ops.push(`${MARGIN_X} ${yTop - 18} ${CONTENT_W} 20 re f`);
    ops.push(`0.478 0.110 0.204 rg`);
    ops.push(`${MARGIN_X} ${yTop - 18} 4 20 re f`);
    ops.push(
      `BT /F2 10 Tf 0.478 0.110 0.204 rg ${MARGIN_X + 12} ${yTop - 11} Td (${sanitizePdfText(label)}) Tj ET`
    );
    return yTop - 30;
  };

  const addParagraphs = (pageIdx, startY, paragraphs, fontSize = 10, maxChars = 86) => {
    const ops = pages[pageIdx];
    let y = startY;
    for (const p of paragraphs) {
      const wrapped = wrapPdfLine(p, maxChars);
      for (const line of wrapped) {
        ops.push(
          `BT /F1 ${fontSize} Tf 0.14 0.10 0.12 rg ${MARGIN_X + 4} ${y} Td (${sanitizePdfText(line)}) Tj ET`
        );
        y -= fontSize + 5;
      }
      y -= 4;
    }
    return y;
  };

  const addBulletList = (pageIdx, startY, items, fontSize = 9.8, maxChars = 82) => {
    const ops = pages[pageIdx];
    let y = startY;
    for (const item of items) {
      const wrapped = wrapPdfLine(item, maxChars);
      wrapped.forEach((line, idx) => {
        const prefix = idx === 0 ? "- " : "  ";
        const font = idx === 0 ? "/F2" : "/F1";
        ops.push(
          `BT ${font} ${fontSize} Tf 0.16 0.12 0.14 rg ${MARGIN_X + 8} ${y} Td (${sanitizePdfText(prefix + line)}) Tj ET`
        );
        y -= fontSize + 4.8;
      });
      y -= 3;
    }
    return y;
  };

  const addKpiRow = (pageIdx, yTop, cards) => {
    const ops = pages[pageIdx];
    const gap = 10;
    const cardW = (CONTENT_W - gap * (cards.length - 1)) / cards.length;
    const cardH = 52;
    const boxY = yTop - cardH;

    cards.forEach((c, idx) => {
      const x = MARGIN_X + idx * (cardW + gap);
      ops.push(`0.992 0.976 0.980 rg`);
      ops.push(`${x.toFixed(2)} ${boxY.toFixed(2)} ${cardW.toFixed(2)} ${cardH} re f`);
      ops.push(`0.85 0.72 0.76 RG 0.8 w`);
      ops.push(`${x.toFixed(2)} ${boxY.toFixed(2)} ${cardW.toFixed(2)} ${cardH} re S`);

      ops.push(
        `BT /F2 7.5 Tf 0.478 0.110 0.204 rg ${(x + 10).toFixed(2)} ${(boxY + 34).toFixed(2)} Td (${sanitizePdfText(c.label.toUpperCase())}) Tj ET`
      );
      ops.push(
        `BT /F2 11.5 Tf 0.12 0.08 0.10 rg ${(x + 10).toFixed(2)} ${(boxY + 14).toFixed(2)} Td (${sanitizePdfText(c.value)}) Tj ET`
      );
    });

    return boxY - 18;
  };

  addBanner(
    0,
    "PLANWISE AI - PROJECT PLANNING WORKSPACE",
    report.title,
    `Project: ${report.project} (${report.projectType})  |  Type: ${report.type}  |  Generated: ${report.generatedDate}`
  );

  let y1 = PAGE_H - 144;
  y1 = addKpiRow(0, y1, [
    { label: "Estimated Duration", value: report.estimatedDuration },
    { label: "Estimated Budget", value: report.estimatedCost },
    { label: "Required Team", value: `${report.teamCount} Members` },
    { label: "ML Confidence", value: report.confidence },
  ]);

  y1 = addSectionHeader(0, y1, "1. EXECUTIVE SUMMARY & ESTIMATION OVERVIEW");
  y1 = addParagraphs(
    0,
    y1,
    [
      report.summary,
      `Report Status: ${report.status}  |  Governance & Request Workflow: ${report.devRequestStatus}.`,
    ],
    10,
    86
  );

  y1 = addSectionHeader(0, y1 - 4, "2. TEAM & RESOURCE ALLOCATION PLAN");
  y1 = addParagraphs(
    0,
    y1,
    [
      "Role sizing reflects project workload and complexity. Final developer assignments are confirmed by the PlanWise Admin after reviewing availability, skills, and active allocations.",
    ],
    9.5,
    88
  );
  addBulletList(0, y1, report.teamBreakdown, 9.6, 82);

  addBanner(
    1,
    "PLANWISE AI - TECHNICAL & RISK ANALYSIS (PART 2)",
    `${report.project} - Architecture & Risk Matrix`,
    `Report Reference: ${report.title}  |  Confidence Score: ${report.confidence}`
  );

  let y2 = PAGE_H - 144;
  y2 = addSectionHeader(1, y2, "3. RECOMMENDED TECHNOLOGY STACK & ARCHITECTURE");
  y2 = addParagraphs(
    1,
    y2,
    [
      `Selected Stack: ${report.techStack.join("  •  ")}.`,
      "Architecture follows a modular separation of presentation layer, structured API layer, relational/analytical storage, and AI/ML estimation services.",
    ],
    9.8,
    86
  );

  y2 = addSectionHeader(1, y2 - 6, "4. IDENTIFIED PROJECT RISKS & MITIGATION STRATEGIES");
  y2 = addParagraphs(
    1,
    y2,
    [
      "Each risk item below highlights potential schedule or quality impact alongside a concrete mitigation step for proactive tracking.",
    ],
    9.5,
    88
  );
  y2 = addBulletList(1, y2, report.topRisks, 9.8, 82);

  y2 = addSectionHeader(1, y2 - 6, "5. RISK GOVERNANCE & MONITORING NOTES");
  addParagraphs(
    1,
    y2,
    [
      "High-severity items should be reviewed weekly during sprint planning and updated in the Project Risks module as mitigation actions are completed.",
      "Scope changes after milestone freeze should be evaluated against timeline and resource capacity before approval.",
    ],
    9.6,
    86
  );

  addBanner(
    2,
    "PLANWISE AI - ROADMAP & FINANCIAL SUMMARY (PART 3)",
    `${report.project} - Milestones & Budget Breakdown`,
    `Estimated Duration: ${report.estimatedDuration}  |  Estimated Budget: ${report.estimatedCost}`
  );

  let y3 = PAGE_H - 144;
  y3 = addSectionHeader(2, y3, "6. PHASED EXECUTION ROADMAP & MILESTONES");
  y3 = addParagraphs(
    2,
    y3,
    [
      "Phased delivery ensures early validation of core requirements, steady engineering velocity, and structured quality assurance prior to production release.",
    ],
    9.5,
    88
  );
  y3 = addBulletList(2, y3, report.milestones, 9.8, 82);

  y3 = addSectionHeader(2, y3 - 6, "7. FINANCIAL PLANNING & BUDGET ALLOCATION");
  y3 = addParagraphs(
    2,
    y3,
    [
      `Total Estimated Project Budget: ${report.estimatedCost} across ${report.estimatedDuration}.`,
    ],
    9.8,
    86
  );
  y3 = addBulletList(2, y3, report.financialBreakdown, 9.8, 82);

  y3 = addSectionHeader(2, y3 - 6, "8. DEVELOPMENT REQUEST & WORKSPACE SIGN-OFF");
  addParagraphs(
    2,
    y3,
    [
      `Current Request Status: ${report.devRequestStatus}.`,
      "Prepared via PlanWise AI Project Planning Workspace for stakeholder review, resource coordination, and execution planning.",
    ],
    9.6,
    86
  );

  pages.forEach((ops, idx) => {
    const pageNum = idx + 1;
    ops.push(`0.85 0.72 0.76 RG 0.6 w`);
    ops.push(
      `${MARGIN_X} ${PAGE_H - 28} ${PAGE_W - MARGIN_X} ${PAGE_H - 28} m ${PAGE_W - MARGIN_X} ${PAGE_H - 28} l S`
    );
    ops.push(
      `BT /F1 8 Tf 0.45 0.36 0.40 rg ${MARGIN_X} ${PAGE_H - 21} Td (PlanWise AI Official Report - ${sanitizePdfText(report.project)}) Tj ET`
    );
    ops.push(
      `BT /F1 8 Tf 0.45 0.36 0.40 rg ${PAGE_W - MARGIN_X - 68} ${PAGE_H - 21} Td (Page ${pageNum} of 3) Tj ET`
    );

    ops.push(`${MARGIN_X} 34 m ${PAGE_W - MARGIN_X} 34 l S`);
    ops.push(
      `BT /F1 8 Tf 0.45 0.36 0.40 rg ${MARGIN_X} 21 Td (Generated by PlanWise AI  |  ${sanitizePdfText(report.generatedDate)}) Tj ET`
    );
    ops.push(
      `BT /F2 8 Tf 0.478 0.110 0.204 rg ${PAGE_W - MARGIN_X - 68} 21 Td (Page ${pageNum} of 3) Tj ET`
    );
  });

  const objects = [];
  const addObject = (body) => {
    objects.push(body);
    return objects.length;
  };

  const catalogId = addObject("");
  const pagesId = addObject("");
  const fontRegularId = addObject(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"
  );
  const fontBoldId = addObject(
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"
  );

  const pageObjectIds = pages.map((ops) => {
    const streamData = ops.join("\n");
    const contentId = addObject(
      `<< /Length ${streamData.length} >>\nstream\n${streamData}\nendstream`
    );
    return addObject(
      `<< /Type /Page /Parent ${pagesId} 0 R /MediaBox [0 0 ${PAGE_W.toFixed(2)} ${PAGE_H.toFixed(2)}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
  });

  objects[pagesId - 1] = `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pageObjectIds.length} >>`;
  objects[catalogId - 1] = `<< /Type /Catalog /Pages ${pagesId} 0 R >>`;

  let pdf = "%PDF-1.4\n";
  const offsets = [0];

  objects.forEach((objBody, index) => {
    offsets.push(pdf.length);
    pdf += `${index + 1} 0 obj\n${objBody}\nendobj\n`;
  });

  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) {
    const padded = String(offsets[i]).padStart(10, "0");
    pdf += `${padded} 00000 n \n`;
  }

  pdf += `trailer\n<< /Size ${objects.length + 1} /Root ${catalogId} 0 R >>\nstartxref\n${xrefStart}\n%%EOF`;

  return new Blob([pdf], { type: "application/pdf" });
}

function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.rel = "noopener";
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 2000);
}

function downloadPdfReport(report) {
  const blob = generateThreePagePdfBlob(report);
  const slug = report.project.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  triggerFileDownload(blob, `${slug}-planwise-3page-report.pdf`);
}

function buildTextReport(report) {
  const lines = [
    "====================================================================",
    "PLANWISE AI — STRUCTURED PROJECT REPORT",
    "====================================================================",
    `Report Title      : ${report.title}`,
    `Project Name      : ${report.project} (${report.projectType})`,
    `Report Type       : ${report.type}`,
    `Generated Date    : ${report.generatedDate}`,
    `Status            : ${report.status}`,
    `Estimated Duration: ${report.estimatedDuration}`,
    `Estimated Budget  : ${report.estimatedCost}`,
    `ML Confidence     : ${report.confidence}`,
    `Required Team     : ${report.teamCount} Resources`,
    `Dev Request Status: ${report.devRequestStatus}`,
    "--------------------------------------------------------------------",
    "1. EXECUTIVE SUMMARY",
    "--------------------------------------------------------------------",
    report.summary,
    "",
    "--------------------------------------------------------------------",
    "2. TEAM & RESOURCE ALLOCATION",
    "--------------------------------------------------------------------",
    ...report.teamBreakdown.map((item) => `  • ${item}`),
    "",
    "--------------------------------------------------------------------",
    "3. RECOMMENDED TECHNOLOGY STACK",
    "--------------------------------------------------------------------",
    `  • ${report.techStack.join(" | ")}`,
    "",
    "--------------------------------------------------------------------",
    "4. KEY RISKS & MITIGATION",
    "--------------------------------------------------------------------",
    ...report.topRisks.map((item) => `  • ${item}`),
    "",
    "--------------------------------------------------------------------",
    "5. DELIVERY MILESTONES",
    "--------------------------------------------------------------------",
    ...report.milestones.map((item) => `  • ${item}`),
    "",
    "--------------------------------------------------------------------",
    "6. FINANCIAL BREAKDOWN",
    "--------------------------------------------------------------------",
    ...report.financialBreakdown.map((item) => `  • ${item}`),
    "====================================================================",
    "Generated by PlanWise AI — Project Planning & Estimation Workspace",
    "====================================================================",
  ];

  return lines.join("\n");
}

function downloadTextReport(report) {
  const content = buildTextReport(report);
  const blob = new Blob([content], { type: "text/plain;charset=utf-8;" });
  const slug = report.project.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  triggerFileDownload(blob, `${slug}-planwise-report.txt`);
}

function Reports() {
  const [globalTheme, setGlobalTheme] = useState(() => resolveGlobalTheme());
  const [reports] = useState(INITIAL_REPORTS);
  const [searchQuery, setSearchQuery] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [activeReport, setActiveReport] = useState(null);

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

  useEffect(() => {
    if (!activeReport) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setActiveReport(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [activeReport]);

  const totalReports = reports.length;

  const projectsCovered = useMemo(
    () => new Set(reports.map((item) => item.project)).size,
    [reports]
  );

  const reportTypesCount = useMemo(
    () => new Set(reports.map((item) => item.type)).size,
    [reports]
  );

  const reportTypes = useMemo(
    () => ["All", ...new Set(reports.map((item) => item.type))],
    [reports]
  );

  const filteredReports = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();

    return reports.filter((item) => {
      const matchesType = typeFilter === "All" || item.type === typeFilter;
      const matchesQuery =
        !q ||
        item.title.toLowerCase().includes(q) ||
        item.project.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        item.generatedDate.toLowerCase().includes(q);

      return matchesType && matchesQuery;
    });
  }, [reports, searchQuery, typeFilter]);

  return (
    <div
      className={`reports-page theme-${globalTheme}`}
      data-theme={globalTheme}
    >
      {/* PAGE HEADER */}
      <header
        className="reports-header rpt-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="reports-eyebrow">PROJECT REPORTS</span>
          <h1>Reports</h1>
          <p>
            View, review, and download complete project estimation, risk,
            planning, resource, and financial reports.
          </p>
        </div>
      </header>

      {/* SUMMARY STATS */}
      <section className="reports-summary-grid">
        <div
          className="reports-stat-card rpt-anim-card"
          style={{ "--card-delay": "60ms" }}
        >
          <div className="reports-stat-icon">
            <FileText size={20} />
          </div>
          <div>
            <span>Total Reports</span>
            <strong>{totalReports}</strong>
          </div>
        </div>

        <div
          className="reports-stat-card rpt-anim-card"
          style={{ "--card-delay": "110ms" }}
        >
          <div className="reports-stat-icon">
            <FolderKanban size={20} />
          </div>
          <div>
            <span>Projects Covered</span>
            <strong>{projectsCovered}</strong>
          </div>
        </div>

        <div
          className="reports-stat-card rpt-anim-card"
          style={{ "--card-delay": "160ms" }}
        >
          <div className="reports-stat-icon">
            <Layers size={20} />
          </div>
          <div>
            <span>Report Types</span>
            <strong>{reportTypesCount}</strong>
          </div>
        </div>
      </section>

      {/* GENERATED REPORTS TABLE SECTION */}
      <section
        className="reports-table-card rpt-anim-enter"
        style={{ "--section-delay": "180ms" }}
      >
        <div className="reports-card-top">
          <div>
            <span className="reports-section-label">GENERATED REPORTS</span>
            <h2>Available Reports</h2>
            <p>
              Each report contains the available project estimation, planning,
              risk, resource, technology, milestone, and financial information.
            </p>
          </div>

          <span className="reports-count-pill">
            {filteredReports.length}{" "}
            {filteredReports.length === 1 ? "Report" : "Reports"}
          </span>
        </div>

        <div className="reports-toolbar">
          <div className="reports-search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Search report title, project, or type..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </div>

          <select
            className="reports-type-select"
            value={typeFilter}
            onChange={(event) => setTypeFilter(event.target.value)}
            aria-label="Filter reports by type"
          >
            {reportTypes.map((type) => (
              <option key={type} value={type}>
                {type === "All" ? "All Report Types" : type}
              </option>
            ))}
          </select>
        </div>

        <div className="reports-table-scroll">
          <table className="reports-table">
            <thead>
              <tr>
                <th>Report</th>
                <th>Project</th>
                <th>Type</th>
                <th>Generated</th>
                <th>Status</th>
                <th className="actions-col">Actions</th>
              </tr>
            </thead>

            <tbody>
              {filteredReports.length > 0 ? (
                filteredReports.map((report) => (
                  <tr key={report.id}>
                    <td>
                      <div className="report-name-cell">
                        <div className="report-file-badge">
                          <FileSpreadsheet size={16} />
                        </div>
                        <div>
                          <strong>{report.title}</strong>
                          <span>{report.formatHint}</span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="report-project-text">
                        {report.project}
                      </span>
                    </td>

                    <td>
                      <span className="report-type-pill">{report.type}</span>
                    </td>

                    <td>
                      <span className="report-date-text">
                        {report.generatedDate}
                      </span>
                    </td>

                    <td>
                      <span className="report-status-badge">
                        <CheckCircle2 size={13} />
                        <span>{report.status}</span>
                      </span>
                    </td>

                    <td>
                      <div className="report-actions-group">
                        <button
                          type="button"
                          className="rpt-action-btn rpt-btn-view"
                          onClick={() => setActiveReport(report)}
                        >
                          <Eye size={14} />
                          <span>View</span>
                        </button>

                        <button
                          type="button"
                          className="rpt-action-btn rpt-btn-pdf"
                          onClick={() => downloadPdfReport(report)}
                          title="Download 3-page PDF report"
                        >
                          <Download size={14} />
                          <span>Download PDF</span>
                        </button>

                        <button
                          type="button"
                          className="rpt-action-btn rpt-btn-txt"
                          onClick={() => downloadTextReport(report)}
                        >
                          <FileText size={14} />
                          <span>Download TXT</span>
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="reports-empty-cell">
                    No matching reports found. Try clearing your search or type
                    filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* COMPLETE PROJECT REPORTING NOTICE */}
      <section
        className="reports-footer-note rpt-anim-card"
        style={{ "--card-delay": "240ms" }}
      >
        <div className="reports-footer-icon">
          <ShieldCheck size={20} />
        </div>

        <div>
          <h3>Complete project reporting</h3>
          <p>
            Downloadable reports combine estimation results, resource planning,
            risks, recommendations, architecture, milestones, financial
            planning, and development-request information into a structured
            3-page project document.
          </p>
        </div>
      </section>

      {/* CLEAN REPORT PREVIEW MODAL */}
      {activeReport && (
        <div
          className="report-modal-overlay"
          onClick={() => setActiveReport(null)}
        >
          <div
            className="report-modal-card"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="report-modal-head">
              <div>
                <span className="reports-section-label">
                  {activeReport.type.toUpperCase()} · {activeReport.generatedDate}
                </span>
                <h2>{activeReport.title}</h2>
                <p>
                  {activeReport.project} · {activeReport.projectType}
                </p>
              </div>

              <button
                type="button"
                className="report-modal-x"
                onClick={() => setActiveReport(null)}
                aria-label="Close report preview"
              >
                <X size={18} />
              </button>
            </div>

            <div className="report-modal-metrics">
              <div>
                <span>Estimated Duration</span>
                <strong>{activeReport.estimatedDuration}</strong>
              </div>
              <div>
                <span>Estimated Budget</span>
                <strong>{activeReport.estimatedCost}</strong>
              </div>
              <div>
                <span>Required Team</span>
                <strong>{activeReport.teamCount} Members</strong>
              </div>
              <div>
                <span>Confidence</span>
                <strong>{activeReport.confidence}</strong>
              </div>
            </div>

            <div className="report-modal-block">
              <h4>Executive Summary</h4>
              <p>{activeReport.summary}</p>
            </div>

            <div className="report-modal-two-col">
              <div className="report-modal-block">
                <h4>Team &amp; Role Allocation</h4>
                <ul>
                  {activeReport.teamBreakdown.map((role) => (
                    <li key={role}>{role}</li>
                  ))}
                </ul>
              </div>

              <div className="report-modal-block">
                <h4>Key Risks &amp; Mitigation</h4>
                <ul>
                  {activeReport.topRisks.map((risk) => (
                    <li key={risk}>{risk}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="report-modal-two-col">
              <div className="report-modal-block">
                <h4>Delivery Milestones</h4>
                <ul>
                  {activeReport.milestones.map((ms) => (
                    <li key={ms}>{ms}</li>
                  ))}
                </ul>
              </div>

              <div className="report-modal-block">
                <h4>Financial Allocation</h4>
                <ul>
                  {activeReport.financialBreakdown.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </div>
            </div>

            <div className="report-modal-block">
              <h4>Recommended Technology Stack</h4>
              <div className="report-modal-tech-row">
                {activeReport.techStack.map((tech) => (
                  <span key={tech} className="report-tech-pill">
                    {tech}
                  </span>
                ))}
              </div>
            </div>

            <div className="report-modal-foot">
              <div className="report-modal-dl-group">
                <button
                  type="button"
                  className="rpt-modal-action-white"
                  onClick={() => downloadPdfReport(activeReport)}
                >
                  <Download size={14} />
                  <span>Download PDF</span>
                </button>

                <button
                  type="button"
                  className="rpt-modal-action-white"
                  onClick={() => downloadTextReport(activeReport)}
                >
                  <FileText size={14} />
                  <span>Download TXT</span>
                </button>
              </div>

              <button
                type="button"
                className="report-modal-close-btn"
                onClick={() => setActiveReport(null)}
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

export default Reports;
import { useEffect, useRef, useState } from "react";
import { Users, Clock, Wallet } from "lucide-react";

import { Staffing } from "./EstimateView";
import { Page, Empty, Modal } from "./WorkspaceUI";
import {
  api,
  money,
  query,
  useSave,
  useWorkspace,
} from "../../services/workspace";
import "./Recommendations.css";

/* =========================================
   CONSTANTS
========================================= */

const CHAT_REFRESH_MS = 5000;

const TECHNOLOGIES = {
  AI: [
    "Python for data processing",
    "A versioned model registry",
    "PostgreSQL for reconciliation history",
  ],
  Web: [
    "React for the interface",
    "FastAPI for service endpoints",
    "PostgreSQL for transactions",
  ],
  Mobile: [
    "Flutter for mobile screens",
    "REST for synchronization",
    "SQLite for offline data",
  ],
  "E-commerce": [
    "A hosted payment gateway",
    "Transactional SQL storage",
    "An idempotent order API",
  ],
};

const DELIVERY_PHASES = [
  "Confirm scope and acceptance criteria",
  "Implement the core workflow",
  "Verify integrations and run acceptance tests",
  "Release and monitor",
];

const PRIORITIES = ["Standard", "High", "Flexible"];

/* =========================================
   CHAT
========================================= */

function useMessages(path) {
  const [messages, setMessages] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    let timer;

    async function poll() {
      try {
        const list = await api(path, "GET", undefined, controller.signal);
        setMessages((prev) => (list.length >= prev.length ? list : prev));
        setLoaded(true);
        setLoadError("");
      } catch (error) {
        if (!controller.signal.aborted) setLoadError(error.message);
      }

      if (!controller.signal.aborted) {
        timer = setTimeout(poll, CHAT_REFRESH_MS);
      }
    }

    poll();

    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path]);

  return { messages, setMessages, loaded, loadError };
}

function Chat({ request, close }) {
  const { user } = useWorkspace();
  const path = `/project-requests/${request.id}/messages`;
  const { messages, setMessages, loaded, loadError } = useMessages(path);

  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const logRef = useRef(null);

  const error = sendError || loadError;

  useEffect(() => {
    const log = logRef.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [messages.length]);

  async function handleSubmit(event) {
    event.preventDefault();

    const body = text.trim();
    if (!body || sending) return;

    setSending(true);
    setSendError("");

    try {
      const sent = await api(path, "POST", { message: body });
      setMessages((prev) =>
        prev.some((m) => m.id === sent.id) ? prev : [...prev, sent]
      );
      setText("");
    } catch (err) {
      setSendError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Modal title={request.name} close={close}>
      <div ref={logRef} className="lw-chat" role="log">
        {messages.length === 0 && (
          <p>{loaded ? "No messages yet." : "Loading conversation…"}</p>
        )}

        {messages.map((m) => {
          const isMine = m.sender_id === user.id;

          return (
            <div key={m.id} className={isMine ? "mine" : ""}>
              <small>
                {isMine ? "You" : m.sender_name} ·{" "}
                {new Date(`${m.created_at}Z`).toLocaleString()}
              </small>
              <p>{m.message}</p>
            </div>
          );
        })}
      </div>

      <form onSubmit={handleSubmit}>
        <textarea
          aria-label="Message"
          placeholder="Write a message…"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={5000}
          disabled={sending}
          required
        />

        {error && <p role="alert">{error}</p>}

        <footer>
          <button type="button" onClick={close}>
            Close
          </button>
          <button
            type="submit"
            className="primary"
            disabled={!loaded || sending || !text.trim()}
          >
            {sending ? "Sending…" : "Send"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

/* =========================================
   PAGE SECTIONS
========================================= */

function MitigationPlan({ project, busy, onToggle }) {
  const { risk } = project.result;
  const completed = project.completed ?? [];

  return (
    <section className="rp-card">
      <h2>Mitigation plan</h2>
      <p>{risk.assignment_policy}</p>

      {risk.mitigations.map((item, index) => (
        <label className="lw-check" key={item}>
          <input
            type="checkbox"
            checked={completed.includes(index)}
            disabled={busy}
            onChange={(e) => onToggle(index, e.target.checked)}
          />
          {item}
        </label>
      ))}

      <p>
        {completed.length} of {risk.mitigations.length} applied
      </p>
      <progress
        aria-label="Mitigation progress"
        value={completed.length}
        max={risk.mitigations.length || 1}
      />
    </section>
  );
}

function DevelopmentRequest({ project, request, busy, onEdit, onChat }) {
  const { result, inputs, team = [] } = project;

  return (
    <section className="rp-card">
      <h2>Development request</h2>
      <p>
        Planned team · {inputs.team} · Assigned · {team.length}
      </p>
      <p>
        {result.available_days == null
          ? "Timeline based on estimated workload and team capacity."
          : `${result.reserve_pct}% reserve over ${result.available_days} available working days.`}
      </p>

      {request ? (
        <>
          <p>
            Status <span className="rp-badge">{request.status}</span>
          </p>
          <p>
            {inputs.priority} priority · {inputs.note}
          </p>

          <div className="lw-tools">
            {request.status === "pending" && (
              <button type="button" disabled={busy} onClick={onEdit}>
                Edit / Withdraw
              </button>
            )}
            <button type="button" onClick={() => onChat(request.id)}>
              Chat with admin
            </button>
          </div>
        </>
      ) : (
        <>
          <p>Send this project to the admin for review and team assignment.</p>
          <button
            type="button"
            className="primary"
            disabled={busy}
            onClick={onEdit}
          >
            Request development
          </button>
        </>
      )}
    </section>
  );
}

function Planning({ project }) {
  const result = project.result;
  const team = project.team ?? [];
  const technologies = TECHNOLOGIES[result.cost_category] ?? [];

  return (
    <div className="rp-stack">
      <section className="rp-card">
        <Staffing result={result} />

        <h3>Skill coverage</h3>
        <div className="rp-list">
          {result.required_roles.map((role) => (
            <div key={role}>
              <strong>{role}</strong>
              <span>
                {result.missing_roles.includes(role)
                  ? "Coverage needed"
                  : "Covered"}
              </span>
            </div>
          ))}
        </div>

        <h3>Resource assignments</h3>
        {team.length > 0 ? (
          team.map((member, index) => (
            <p key={index}>
              {member.name} · {member.role} · {member.weekly_hours} h/week
              available
            </p>
          ))
        ) : (
          <p>
            Unassigned. Ask the admin to confirm staffing before committing to
            the schedule.
          </p>
        )}
      </section>

      <div className="rp-grid">
        <section className="rp-card">
          <h2>Technology recommendations</h2>
          <p>Suggested starting points for {project.type}</p>
          <ul>
            {technologies.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>

          <h3>Suggested system architecture</h3>
          <div className="rp-flow">
            {result.architecture.map((layer) => (
              <span key={layer}>{layer}</span>
            ))}
          </div>
        </section>

        <section className="rp-card">
          <h2>Delivery phases</h2>
          <ol className="rp-steps">
            {DELIVERY_PHASES.map((phase) => (
              <li key={phase}>{phase}</li>
            ))}
          </ol>

          <h3>Planning review</h3>
          {result.review_risks.map((risk) => (
            <p key={risk}>{risk}</p>
          ))}
        </section>
      </div>
    </div>
  );
}

function RequestList({ requests, onChat }) {
  return (
    <section className="rp-card">
      <h2>My requests</h2>
      {requests.map((item) => (
        <footer key={item.id}>
          <span>
            {item.name} · {item.status}
          </span>
          {item.status !== "withdrawn" && (
            <button type="button" onClick={() => onChat(item.id)}>
              Messages
            </button>
          )}
        </footer>
      ))}
    </section>
  );
}

function RequestModal({ project, request, busy, notice, save, close }) {
  const url = `/projects/${project.id}/request`;
  const defaultNote =
    project.inputs.note ||
    (query("assign") === "1"
      ? "Please assign a team and confirm weekly capacity."
      : "");

  function handleSubmit(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));

    save(
      url,
      request ? "PATCH" : "POST",
      data,
      request ? "Request updated" : "Request sent",
      close
    );
  }

  function handleWithdraw() {
    if (!window.confirm("Withdraw this pending request?")) return;
    save(url, "PATCH", { withdraw: true }, "Request withdrawn", close);
  }

  return (
    <Modal title={request ? "Edit request" : "Request development"} close={close}>
      <form onSubmit={handleSubmit}>
        <strong>{project.name}</strong>

        <label>
          Priority
          <select
            name="priority"
            defaultValue={project.inputs.priority || "Standard"}
          >
            {PRIORITIES.map((priority) => (
              <option key={priority}>{priority}</option>
            ))}
          </select>
        </label>

        <label>
          Note for admin
          <textarea
            name="note"
            rows={4}
            maxLength={1000}
            defaultValue={defaultNote}
          />
        </label>

        {notice}

        <footer>
          <button type="button" onClick={close}>
            Close
          </button>
          {request && (
            <button type="button" disabled={busy} onClick={handleWithdraw}>
              Withdraw
            </button>
          )}
          <button type="submit" className="primary" disabled={busy}>
            {request ? "Save changes" : "Submit request"}
          </button>
        </footer>
      </form>
    </Modal>
  );
}

/* =========================================
   PAGE
========================================= */

export default function Recommendations() {
  const { projects, requests } = useWorkspace();
  const { busy, notice, save } = useSave();

  const choices = projects.filter((p) => p.result);

  const [selectedId, setSelectedId] = useState(
    () => Number(query("project")) || null
  );
  const projectId = selectedId ?? choices[0]?.id;
  const project = choices.find((p) => p.id === projectId) ?? choices[0];
  const request = requests.find((r) => r.id === project?.request_id);

  const [editing, setEditing] = useState(
    () => query("assign") === "1" && !project?.request_id
  );
  const [chatId, setChatId] = useState(
    () =>
      Number(query("request")) ||
      (query("assign") === "1" ? project?.request_id : null)
  );
  const activeChat = requests.find((r) => r.id === chatId);

  function toggleMitigation(index, applied) {
    save(
      `/projects/${project.id}/plan`,
      "PATCH",
      { index, applied },
      "Plan updated"
    );
  }

  function renderProject() {
    const result = project.result;
    const metrics = [
      ["Recommended team", result.recommended_team, Users],
      [
        "Estimated / available days",
        `${result.estimated_days ?? "Blocked"} / ${result.available_days ?? "—"}`,
        Clock,
      ],
      [
        result.tentative ? "Tentative quote" : "Estimated cost",
        money(result.cost.total_cost_pkr),
        Wallet,
      ],
    ];

    return (
      <>
        <section className="rp-hero">
          <div className="rp-hero-head">
            <div>
              <h2>{project.name}</h2>
              <p>{project.type}</p>
            </div>
            <select
              aria-label="Project"
              value={project.id}
              onChange={(e) => setSelectedId(Number(e.target.value))}
            >
              {choices.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} · #{item.id}
                </option>
              ))}
            </select>
          </div>

          <div className="rp-metrics">
            {metrics.map(([label, value, Icon]) => (
              <div key={label}>
                <Icon size={20} />
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
        </section>

        <div className="rp-layout">
          <div className="rp-stack">
            <MitigationPlan
              project={project}
              busy={busy}
              onToggle={toggleMitigation}
            />
            <Planning project={project} />
          </div>

          <aside className="rp-stack rp-side">
            <DevelopmentRequest
              project={project}
              request={request}
              busy={busy}
              onEdit={() => setEditing(true)}
              onChat={setChatId}
            />
            {requests.length > 0 && (
              <RequestList requests={requests} onChat={setChatId} />
            )}
          </aside>
        </div>
      </>
    );
  }

  return (
    <Page
      title="Recommendations"
      label="Project planning"
      description="Review delivery needs and work with your administrator."
    >
      <div className="rec-page">
        {notice}

        {project ? renderProject() : <Empty />}

        {!project && requests.length > 0 && (
          <RequestList requests={requests} onChat={setChatId} />
        )}

        {editing && project && (
          <RequestModal
            project={project}
            request={request}
            busy={busy}
            notice={notice}
            save={save}
            close={() => setEditing(false)}
          />
        )}

        {activeChat && (
          <Chat
            key={chatId}
            request={activeChat}
            close={() => setChatId(null)}
          />
        )}
      </div>
    </Page>
  );
}
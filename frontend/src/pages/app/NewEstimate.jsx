import { useState } from "react";
import { Wallet, Clock, Users, ShieldAlert } from "lucide-react";

import { Page } from "./WorkspaceUI";
import { useSave, useWorkspace } from "../../services/workspace";
import "./NewEstimate.css";

const PROJECT_TYPES = [
  "Web Application",
  "Mobile Application",
  "E-Commerce",
  "AI / Machine Learning",
  "Desktop Software",
  "SaaS",
  "Other",
];

const OUTCOMES = [
  ["Effort and cost", "Hours of work and a PKR estimate", Wallet],
  ["Delivery time", "Working days needed for the project", Clock],
  ["Team roles", "The skills your project calls for", Users],
  ["Risks", "What could go wrong and how to reduce it", ShieldAlert],
];

const MAX_DESCRIPTION = 10000;

const TIPS = [
  "Who will use it, and which roles they have",
  "The main features, one per line",
  "Integrations such as payments or email",
  "Limits such as deadline, security or expected traffic",
];

function readDraft(key, enabled) {
  if (!enabled) return {};
  try {
    return JSON.parse(localStorage.getItem(key) || "{}");
  } catch {
    return {};
  }
}

function writeDraft(key, values) {
  try {
    localStorage.setItem(key, JSON.stringify(values));
  } catch {
    // Storage may be disabled.
  }
}

function clearDraft(key) {
  try {
    localStorage.removeItem(key);
  } catch {
    // Storage may be disabled.
  }
}

export default function NewEstimate() {
  const { busy, notice, save } = useSave();
  const { user, settings } = useWorkspace();
  const draftKey = `pw-draft-${user.id}`;

  // Sent with each attempt so the server can recognise a repeat submission
  const [submission] = useState(() => crypto.randomUUID());
  const [draft] = useState(() => readDraft(draftKey, settings.auto_save));
  const [category, setCategory] = useState(draft.project_type || draft.category || "");
  const [description, setDescription] = useState(draft.description || "");

  function handleChange(event) {
    if (!settings.auto_save) return;
    const values = Object.fromEntries(new FormData(event.currentTarget));
    writeDraft(draftKey, values);
  }

  function handleSubmit(event) {
    event.preventDefault();
    const fields = Object.fromEntries(new FormData(event.currentTarget));

    save(
      "/estimates",
      "POST",
      { ...fields, submission },
      "Estimate saved",
      (project) => {
        clearDraft(draftKey);
        location.assign(`/app/projects/${project.id}`);
      }
    );
  }

  return (
    <Page
      title="Create a new estimate"
      label="Project estimation"
      description="Describe what you want to build. We’ll estimate effort, cost, delivery time, team roles and risks."
      action={
        <a className="new-estimate-back-link" href="/app/dashboard">
          Back to dashboard
        </a>
      }
    >
      <div className="ne-page">
        <form className="ne-card" onSubmit={handleSubmit} onChange={handleChange}>
          <h2>Project requirements</h2>

          <fieldset disabled={busy}>
            <div className="ne-pair">
              <label>
                Project name
                <input
                  name="name"
                  defaultValue={draft.name}
                  placeholder="e.g. Inventory management system"
                  required
                  minLength={2}
                  maxLength={150}
                />
              </label>

              <label>
                Project type
                <select
                  name="project_type"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  required
                >
                  <option value="">Choose a type</option>
                  {PROJECT_TYPES.map((type) => (
                    <option key={type}>{type}</option>
                  ))}
                </select>
              </label>
            </div>

            <label>
              Project description
              <textarea
                name="description"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Describe users, features, integrations and constraints."
                rows={9}
                required
                minLength={10}
                maxLength={MAX_DESCRIPTION}
              />
            </label>
            <small>
              {description.length.toLocaleString()} /{" "}
              {MAX_DESCRIPTION.toLocaleString()}
            </small>
            <details>
              <summary>Technology and project context (optional)</summary>
              <label>Technology stack
                <input name="technology" maxLength={300} defaultValue={draft.technology} placeholder="e.g. C++, MySQL" />
              </label>
              <div className="ne-pair">
                <label>Category<input name="category" maxLength={100} defaultValue={draft.category === draft.project_type ? "" : draft.category} placeholder="e.g. Feature enhancement" /></label>
                <label>Domain<input name="domain" maxLength={120} defaultValue={draft.domain} placeholder="e.g. Human resources" /></label>
              </div>
            </details>
          </fieldset>

          {notice}

          <footer>
            <a href="/app/projects">Cancel</a>
            <button type="submit" disabled={busy}>
              {busy ? "Calculating…" : "Generate estimate"}
            </button>
          </footer>
        </form>

        <aside className="ne-card">
          <h2>What you will get</h2>
          <ul>
            {OUTCOMES.map(([title, text, Icon]) => (
              <li key={title}>
                <span>
                  <Icon size={18} />
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{text}</p>
                </div>
              </li>
            ))}
          </ul>

          <div className="ne-tips">
            <h3>For a better estimate, include</h3>
            <ol>
              {TIPS.map((tip) => (
                <li key={tip}>{tip}</li>
              ))}
            </ol>
          </div>
        </aside>
      </div>
    </Page>
  );
}
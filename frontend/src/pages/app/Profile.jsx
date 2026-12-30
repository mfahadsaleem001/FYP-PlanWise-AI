import { useState } from "react";
import {
  ArrowUpRight,
  Camera,
  Check,
  FileText,
  FolderKanban,
  KeyRound,
  LogOut,
  Mail,
  ShieldCheck,
  SlidersHorizontal,
  Trash2,
  UserRound,
  X,
} from "lucide-react";
import { useWorkspace, useSave, date, signOut } from "../../services/workspace";
import { Page, Stats, Modal } from "./WorkspaceUI";
import "./Profile.css";

const MAX_AVATAR_BYTES = 4 * 1000 * 1000;
const ALLOWED_AVATAR_TYPES = ["image/jpeg", "image/png", "image/webp"];
const AVATAR_SIZE = 160;

const PROFILE_FIELDS = [
  { key: "name", label: "Full name", max: 100, required: true, minLength: 2 },
  { key: "title", label: "Job title", max: 80 },
  { key: "company", label: "Organization", max: 100 },
  { key: "phone", label: "Phone", max: 40 },
];

function Editor({ password, close }) {
  const { user } = useWorkspace();
  const { save, notice, busy } = useSave();

  const [error, setError] = useState("");
  const [avatar, setAvatar] = useState(user?.avatar || "");

  async function handlePhoto(event) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_AVATAR_BYTES || !ALLOWED_AVATAR_TYPES.includes(file.type)) {
      setError("Choose a JPEG, PNG or WebP up to 4 MB.");
      return;
    }

    try {
      const bitmap = await createImageBitmap(file);
      const canvas = document.createElement("canvas");
      canvas.width = AVATAR_SIZE;
      canvas.height = AVATAR_SIZE;

      const crop = Math.min(bitmap.width, bitmap.height);
      const sx = (bitmap.width - crop) / 2;
      const sy = (bitmap.height - crop) / 2;

      canvas
        .getContext("2d")
        ?.drawImage(bitmap, sx, sy, crop, crop, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
      bitmap.close();

      setAvatar(canvas.toDataURL("image/jpeg", 0.82));
      setError("");
    } catch {
      setError("Could not read this image.");
    }
  }

  function handleSubmit(e) {
    e.preventDefault();
    const values = Object.fromEntries(new FormData(e.currentTarget));

    if (password && values.confirm !== values.password) {
      setError("Passwords do not match.");
      return;
    }

    delete values.confirm;
    if (!password) values.avatar = avatar;

    setError("");
    save(
      password ? "/password" : "/profile",
      "PUT",
      values,
      "Saved",
      password ? signOut : close
    );
  }

  const feedback = error || notice;

  return (
    <Modal title={password ? "Change password" : "Edit profile"} close={close}>
      <form className="profile-editor-form" onSubmit={handleSubmit}>
        {password ? (
          <div className="profile-form-stack">
            <label className="profile-field">
              <span>Current password</span>
              <input
                type="password"
                name="current"
                autoComplete="current-password"
                required
                maxLength={128}
              />
            </label>

            <label className="profile-field">
              <span>New password</span>
              <input
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
              />
            </label>

            <label className="profile-field">
              <span>Confirm password</span>
              <input
                name="confirm"
                type="password"
                autoComplete="new-password"
                required
                minLength={10}
                maxLength={128}
              />
            </label>

            <p className="profile-helper-text">
              Use at least 10 characters. Sign in again after saving.
            </p>
          </div>
        ) : (
          <div className="profile-form-stack">
            <div className="profile-avatar-editor">
              {avatar ? (
                <img className="lw-photo profile-avatar-preview" src={avatar} alt="Profile preview" />
              ) : (
                <div className="profile-avatar-placeholder" aria-hidden="true">
                  <UserRound size={28} />
                </div>
              )}

              <div className="profile-avatar-actions">
                <label className="profile-upload-btn">
                  <Camera size={15} aria-hidden="true" />
                  <span>Profile photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={handlePhoto}
                  />
                </label>

                {avatar && (
                  <button
                    type="button"
                    className="profile-ghost-btn"
                    onClick={() => setAvatar("")}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                    <span>Remove photo</span>
                  </button>
                )}
              </div>
            </div>

            <label className="profile-field">
              <span>Email</span>
              <input readOnly value={user?.email || ""} />
            </label>

            <div className="profile-form-grid">
              {PROFILE_FIELDS.map(({ key, label, max, required, minLength }) => (
                <label className="profile-field" key={key}>
                  <span>{label}</span>
                  <input
                    name={key}
                    required={Boolean(required)}
                    minLength={minLength}
                    maxLength={max}
                    defaultValue={user?.[key] || ""}
                  />
                </label>
              ))}
            </div>
          </div>
        )}

        {feedback && <div className="profile-feedback">{feedback}</div>}

        <footer className="profile-modal-footer">
          <button type="button" className="profile-ghost-btn" onClick={close}>
            <X size={14} aria-hidden="true" />
            <span>Close</span>
          </button>
          <button type="submit" className="primary profile-save-btn" disabled={busy}>
            <Check size={14} aria-hidden="true" />
            <span>{busy ? "Saving..." : "Save changes"}</span>
          </button>
        </footer>
      </form>
    </Modal>
  );
}

export default function Profile() {
  const { user, projects, requests, settings } = useWorkspace();
  const [modal, setModal] = useState("");

  const projectList = Array.isArray(projects) ? projects : [];
  const requestList = Array.isArray(requests) ? requests : [];
  const estimateCount = projectList.filter((p) => p.result).length;

  const personalRows = [
    ["Email", user?.email],
    ["Phone", user?.phone],
    ["Organization", user?.company],
    ["Job title", user?.title],
  ];

  const preferenceRows = [
    ["Budget currency", "PKR"],
    ["Estimate draft auto-save", settings?.auto_save ? "On" : "Off"],
    ["High-risk and gap alerts", settings?.risk_alerts ? "On" : "Off"],
  ];

  return (
    <Page
      label="Account"
      title="Profile"
      description="Your personal details and account security."
      action={
        <button
          type="button"
          className="profile-edit-btn"
          onClick={() => setModal("edit")}
        >
          Edit profile
        </button>
      }
    >
      <div className="profile-page">
        <section className="lw-panel profile-hero-card">
          <div className="profile-identity">
            {user?.avatar ? (
              <img className="lw-photo profile-avatar" src={user.avatar} alt="Profile" />
            ) : (
              <div className="profile-avatar profile-avatar--fallback" aria-hidden="true">
                <UserRound size={30} />
              </div>
            )}

            <div className="profile-identity-meta">
              <h2>{user?.name || "Account"}</h2>
              <p>{user?.email || ""}</p>
              <small>Joined {date(user?.joined)}</small>
            </div>
          </div>
        </section>

        <Stats
          items={[
            ["Projects", projectList.length, FolderKanban],
            ["Estimates", estimateCount, FileText],
            ["Requests", requestList.length, Mail],
          ]}
        />

        <div className="lw-grid profile-columns">
          <section className="lw-panel profile-card">
            <header className="profile-card-head">
              <UserRound size={18} aria-hidden="true" />
              <h2>Personal information</h2>
            </header>

            <div className="lw-list profile-kv-list">
              {personalRows.map(([label, value]) => (
                <div className="profile-kv-row" key={label}>
                  <span>{label}</span>
                  <strong>{value || "Not set"}</strong>
                </div>
              ))}
            </div>
          </section>

          <aside className="lw-panel profile-card">
            <header className="profile-card-head">
              <ShieldCheck size={18} aria-hidden="true" />
              <h2>Account security</h2>
            </header>

            <p className="profile-card-copy">
              Use your sign-in email and password to access your projects.
            </p>

            <button
              type="button"
              className="profile-security-btn"
              onClick={() => setModal("password")}
            >
              <KeyRound size={15} aria-hidden="true" />
              <span>Change password</span>
            </button>

            <footer className="profile-security-footer">
              <a className="profile-link" href="/app/settings">
                Preferences
              </a>
              <button
                type="button"
                className="profile-signout-btn"
                onClick={signOut}
              >
                <LogOut size={14} aria-hidden="true" />
                <span>Sign out</span>
              </button>
            </footer>
          </aside>
        </div>

        <section className="lw-panel profile-card">
          <header className="profile-card-head">
            <SlidersHorizontal size={18} aria-hidden="true" />
            <h2>Workspace preferences</h2>
          </header>

          <div className="lw-list profile-kv-list">
            {preferenceRows.map(([label, value]) => (
              <div className="profile-kv-row" key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>

          <a className="profile-link profile-manage-link" href="/app/settings">
            <span>Manage preferences</span>
            <ArrowUpRight size={15} aria-hidden="true" />
          </a>
        </section>

        {modal && (
          <Editor
            password={modal === "password"}
            close={() => setModal("")}
          />
        )}
      </div>
    </Page>
  );
}
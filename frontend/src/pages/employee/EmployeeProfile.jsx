import { employeeApi, useEmployee, initials as getInitials, displayDate } from "./employeeApi";
import { useState } from "react";
import {
  BadgeCheck, BriefcaseBusiness, Building2, CalendarDays, CheckCircle2,
  Code2, FileText, IdCard, LockKeyhole, Mail, MapPin, Pencil, Phone,
  Save, UserRound, X,
} from "lucide-react";
import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeProfile.css";

const personalFields = [
  ["firstName", "First name", UserRound, "given-name"],
  ["lastName", "Last name", UserRound, "family-name"],
  ["phone", "Phone", Phone, "tel"],
  ["location", "Location", MapPin, "off"],
];

const workFields = [
  ["experience", "Experience", Building2],
  ["role", "Position", BriefcaseBusiness],
  ["employeeId", "Employee ID", IdCard],
  ["joinedDate", "Joined", CalendarDays],
];

function Panel({ title, icon: Icon, tone, delay, children }) {
  return (
    <section className="ed-card epr-panel" style={{ "--tone": `var(--ed-${tone})`, "--delay": delay }}>
      <h2><Icon size={19} aria-hidden="true" />{title}</h2>
      {children}
    </section>
  );
}

function Detail({ label, icon: Icon, children }) {
  return (
    <div className="epr-detail">
      <dt><Icon size={15} aria-hidden="true" />{label}</dt>
      <dd>{children || "Not provided"}</dd>
    </div>
  );
}

export default function EmployeeProfile() {
  const { profile: account, refresh } = useEmployee();
  const [firstName, ...rest] = account.name.split(" ");
  const profile = { ...account, firstName, lastName: rest.join(" "), employeeId: account.id,
    joinedDate: displayDate(account.joined) };
  const skills = profile.skills;
  const [draft, setDraft] = useState(null);
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const initials = getInitials(profile.name);

  function change(event) {
    const { name, value } = event.target;
    setDraft(current => ({ ...current, [name]: value }));
  }

  async function save(event) {
    event.preventDefault();
    if (!draft || busy) return;
    setBusy(true);
    try {
      await employeeApi("/profile", "PUT", {
        name: [draft.firstName.trim(), draft.lastName.trim()].filter(Boolean).join(" "),
        phone: draft.phone, location: draft.location, bio: draft.bio,
      });
      await refresh();
      setDraft(null);
      setNotice("Profile saved.");
    } catch (err) {
      setNotice(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="ed-page epr-page">
      <header className="planner-header">
        <div className="planner-date">
          <span>Profile</span>
          <strong>{initials}</strong>
          <span>{profile.employeeId}</span>
        </div>
        <div className="planner-copy">
          <span>Employee profile</span>
          <h1>{profile.firstName} {profile.lastName}</h1>
          <p>{profile.role}</p>
          <div className="epr-status"><CheckCircle2 size={14} /> Active</div>
        </div>
        <div className="epr-actions">
          {!draft ? (
            <button className="epr-edit" onClick={() => { setDraft(profile); setNotice(""); }}>
              <Pencil size={16} /> Edit profile
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setDraft(null)}><X size={16} /> Cancel</button>
              <button className="epr-save" disabled={busy} type="submit" form="employee-info"><Save size={16} /> Save changes</button>
            </>
          )}
        </div>
      </header>
      {notice && <p className="epr-note" role="status"><BadgeCheck size={18} /> {notice}</p>}
      <form id="employee-info" onSubmit={save} onKeyDown={event => {
        if (event.key === "Escape") setDraft(null);
      }}>
        <Panel title="Personal information" icon={UserRound} tone="wine" delay="40ms">
          <dl className="epr-fields">
            {personalFields.map(([name, label, Icon, autocomplete]) => (
              <Detail key={name} label={label} icon={Icon}>
                {draft ? (
                  <input name={name} aria-label={label} autoComplete={autocomplete}
                    type={name === "phone" ? "tel" : "text"}
                    required={name === "firstName"}
                    pattern={name.endsWith("Name") ? ".*\\S.*" : undefined}
                    maxLength={name === "phone" ? 30 : 90}
                    value={draft[name]} onChange={change} />
                ) : profile[name]}
              </Detail>
            ))}
            <Detail label="Email address" icon={Mail}>{profile.email}</Detail>
          </dl>
        </Panel>
        <Panel title="Employment details" icon={BriefcaseBusiness} tone="indigo" delay="90ms">
          <dl className="epr-fields">
            {workFields.map(([name, label, Icon]) => (
              <Detail key={name} label={label} icon={Icon}>{profile[name]}</Detail>
            ))}
          </dl>
          <p className="epr-note"><LockKeyhole size={15} /> Your admin manages your email, employment details and account status.</p>
        </Panel>
        <Panel title="Professional summary" icon={FileText} tone="teal" delay="140ms">
          {draft ? (
            <>
              <textarea name="bio" aria-label="Professional summary" rows={4} maxLength={600}
                value={draft.bio} onChange={change} />
              <small>{draft.bio.length} / 600</small>
            </>
          ) : <p className="epr-bio">{profile.bio || "No summary added yet."}</p>}
        </Panel>
        <Panel title="Professional skills" icon={Code2} tone="gold" delay="190ms">
          <ul className="epr-skills">
            {!skills.length && <li>No skills added</li>}
            {skills.map(skill => <li key={skill}>{skill}</li>)}
          </ul>
        </Panel>
        {draft && (
          <div className="epr-actions">
            <button type="button" onClick={() => setDraft(null)}><X size={16} /> Cancel</button>
            <button className="epr-save" disabled={busy} type="submit"><Save size={16} /> Save changes</button>
          </div>
        )}
      </form>
    </div>
  );
}

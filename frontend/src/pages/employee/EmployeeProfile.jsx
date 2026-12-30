import { useState } from "react";
import {
  BadgeCheck, BriefcaseBusiness, Building2, CalendarDays, CheckCircle2,
  Code2, FileText, IdCard, LockKeyhole, Mail, MapPin, Pencil, Phone,
  Save, UserRound, X,
} from "lucide-react";
import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./EmployeeProfile.css";

const preview = {
  firstName: "Fahad",
  lastName: "Saleem",
  email: "fahad@planwise.ai",
  phone: "+92 300 1234567",
  location: "Islamabad, Pakistan",
  department: "Engineering",
  role: "Backend Developer",
  employeeId: "EMP-001",
  joinedDate: "August 12, 2026",
  bio: "Backend developer responsible for building and maintaining reliable project APIs, backend services, and system integrations.",
};

const skills = [
  "Python", "FastAPI", "Flask", "PostgreSQL", "REST APIs",
  "SQLAlchemy", "Git", "Backend Development",
];

const personalFields = [
  ["firstName", "First name", UserRound, "given-name"],
  ["lastName", "Last name", UserRound, "family-name"],
  ["phone", "Phone", Phone, "tel"],
  ["location", "Location", MapPin, "off"],
];

const workFields = [
  ["department", "Department", Building2],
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
  const [profile, setProfile] = useState(preview);
  const [draft, setDraft] = useState(null);
  const [saved, setSaved] = useState(false);
  const initials = (profile.firstName[0] + profile.lastName[0]).toUpperCase();

  function change(event) {
    const { name, value } = event.target;
    setDraft(current => ({ ...current, [name]: value }));
  }

  function save(event) {
    event.preventDefault();
    if (!draft) return;
    const edited = { ...profile, bio: draft.bio.trim() };
    for (const [name] of personalFields) edited[name] = draft[name].trim();
    setProfile(edited);
    setDraft(null);
    setSaved(true);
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
          <p>{profile.role} · {profile.department}</p>
          <div className="epr-status"><CheckCircle2 size={14} /> Active</div>
        </div>
        <div className="epr-actions">
          {!draft ? (
            <button className="epr-edit" onClick={() => { setDraft(profile); setSaved(false); }}>
              <Pencil size={16} /> Edit profile
            </button>
          ) : (
            <>
              <button type="button" onClick={() => setDraft(null)}><X size={16} /> Cancel</button>
              <button className="epr-save" type="submit" form="employee-info"><Save size={16} /> Save changes</button>
            </>
          )}
        </div>
      </header>
      {saved && <p className="epr-note" role="status"><BadgeCheck size={18} /> Changes saved for this preview only. Leaving or refreshing resets them.</p>}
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
                    required={name === "firstName" || name === "lastName"}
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
            {skills.map(skill => <li key={skill}>{skill}</li>)}
          </ul>
        </Panel>
        {draft && (
          <div className="epr-actions">
            <button type="button" onClick={() => setDraft(null)}><X size={16} /> Cancel</button>
            <button className="epr-save" type="submit"><Save size={16} /> Save changes</button>
          </div>
        )}
      </form>
    </div>
  );
}

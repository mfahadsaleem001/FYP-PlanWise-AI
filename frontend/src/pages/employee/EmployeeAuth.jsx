import { useState } from "react";
import { AlertCircle, ArrowRight, Eye, EyeOff, Lock, ShieldCheck } from "lucide-react";
import BrandMark from "../../components/common/BrandMark";
import "../admin/AdminLogin.css";
import "./EmployeeLogin.css";

export function EmployeeAuth({ setup = false, recovery = false, label, title, description, children }) {
  return (
    <main className="admin-login-page staff-auth">
      <div className="admin-login-container">
        <section className="admin-login-intro">
          <div className="admin-login-brand">
            <BrandMark className="admin-login-brand-mark" />
            <div><strong>PLANWISE</strong><span>EMPLOYEE PORTAL</span></div>
          </div>
          <div className="admin-login-intro-content">
            <span className="admin-login-eyebrow">{recovery ? "ACCOUNT RECOVERY" : setup ? "EMPLOYEE INVITATION" : "EMPLOYEE WORKSPACE"}</span>
            <h1>{recovery ? <>Recover your<br />access.</> : setup ? <>Welcome to<br />PlanWise.</> : <>Your work,<br />in one place.</>}</h1>
            <p>{recovery ? "Use your work email to reset your password and return to your projects." : setup
              ? "Set a password for the account your administrator created for you."
              : "Check your assignments, plan your week and stay in touch with your team."}</p>
          </div>
          <div className="admin-login-security-note">
            <ShieldCheck size={17} />
            <div>
              <strong>{recovery ? "Private reset link" : setup ? "Single-use invitation" : "Protected workspace"}</strong>
              <span>{recovery ? "Use the link within 30 minutes and keep it private." : setup ? "This link expires 30 minutes after it was sent." : "Only invited employees can sign in."}</span>
            </div>
          </div>
        </section>
        <section className="admin-login-card">
          <div className="admin-login-card-header">
            <span className="admin-login-card-label">{label}</span>
            <h2>{title}</h2>
            <p>{description}</p>
          </div>
          {children}
          <div className="admin-login-footer">
            <ArrowRight size={14} />
            <a href={setup || recovery ? "/employee/login" : "/"}>{setup || recovery ? "Back to employee sign in" : "Back to PlanWise AI"}</a>
          </div>
        </section>
      </div>
    </main>
  );
}

export function PasswordField({ name, label, value, onChange, login = false }) {
  const [visible, setVisible] = useState(false);
  return (
    <div className="admin-login-field">
      <div className="admin-login-label-row">
        <label htmlFor={name}>{label}</label>
        {login && <a className="admin-forgot-password" href="/employee/forgot-password">Forgot password?</a>}
      </div>
      <div className="admin-login-input-wrapper">
        <Lock className="admin-input-icon" size={17} />
        <input id={name} name={name} type={visible ? "text" : "password"}
          placeholder={login ? "Enter your password" : name === "password" ? "Create a password" : "Repeat your password"}
          autoComplete={login ? "current-password" : "new-password"} minLength={8} maxLength={128}
          value={value} onChange={onChange} required />
        <button type="button" className="admin-password-toggle"
          aria-label={(visible ? "Hide " : "Show ") + label.toLowerCase()} onClick={() => setVisible(v => !v)}>
          {visible ? <EyeOff size={17} /> : <Eye size={17} />}
        </button>
      </div>
    </div>
  );
}

export function AuthError({ error }) {
  return error && <div className="admin-login-message" role="alert"><AlertCircle size={15} /><span>{error}</span></div>;
}

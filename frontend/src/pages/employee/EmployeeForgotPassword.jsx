import { useState } from "react";
import { ArrowRight, Mail } from "lucide-react";
import { employeeApi } from "./employeeApi";
import { AuthError, EmployeeAuth } from "./EmployeeAuth";
import "./EmployeeForgotPassword.css";

export default function EmployeeForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [busy, setBusy] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      await employeeApi("/forgot-password", "POST", { email: email.trim() });
      setSubmitted(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <EmployeeAuth recovery label="PASSWORD RECOVERY"
      title={submitted ? "Check your email" : "Forgot your password?"}
      description={submitted
        ? "If this email belongs to an active employee account, you’ll receive a single-use reset link."
        : "Enter your work email to request a password reset link."}>
      {submitted ? (
        <button className="admin-forgot-password staff-retry" onClick={() => setSubmitted(false)}>
          Use a different email
        </button>
      ) : (
        <form className="admin-login-form" onSubmit={handleSubmit}>
          <div className="admin-login-field">
            <label htmlFor="recovery-email">Work email</label>
            <div className="admin-login-input-wrapper">
              <Mail className="admin-input-icon" size={17} />
              <input type="email" id="recovery-email" name="email" autoComplete="email"
                placeholder="name@company.com" required value={email} onChange={e => setEmail(e.target.value)} />
            </div>
          </div>
          <AuthError error={error} />
          <button className="admin-login-submit" disabled={busy} type="submit">
            {busy ? "Sending…" : "Send reset link"} <ArrowRight size={17} />
          </button>
        </form>
      )}
    </EmployeeAuth>
  );
}

import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { employeeApi } from "./employeeApi";
import { EmployeeAuth, PasswordField, AuthError } from "./EmployeeAuth";
import "./EmployeeResetPassword.css";

export default function EmployeeResetPassword() {
  const token = new URLSearchParams(location.hash.slice(1)).get("token");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");

  async function submit(event) {
    event.preventDefault();
    if (busy) return;
    if (password !== confirm) return setError("Passwords do not match.");
    setBusy(true);
    setError("");
    try {
      await employeeApi("/reset-password", "POST", { token, password });
      setPassword("");
      setConfirm("");
      setDone(true);
      history.replaceState(history.state, "", location.pathname);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <EmployeeAuth recovery label="PASSWORD RESET"
      title={done ? "Password updated" : token ? "Reset your password" : "Reset link required"}
      description={done ? "Sign in with your new password to continue."
        : token ? "Choose a new password between 8 and 128 characters." : "Open the reset link in your work email."}>
      {!done && token && (
        <form className="admin-login-form" onSubmit={submit}>
          <PasswordField name="password" label="New password" value={password} onChange={e => setPassword(e.target.value)} />
          <PasswordField name="confirm" label="Confirm password" value={confirm} onChange={e => setConfirm(e.target.value)} />
          <AuthError error={error} />
          <button className="admin-login-submit" disabled={busy} type="submit">
            {busy ? "Updating…" : "Reset password"} <ArrowRight size={17} />
          </button>
        </form>
      )}
      {!done && <a className="admin-forgot-password staff-new-link" href="/employee/forgot-password">Request a new link</a>}
    </EmployeeAuth>
  );
}

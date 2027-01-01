import { employeeApi, remember } from "./employeeApi";
import { EmployeeAuth, PasswordField, AuthError } from "./EmployeeAuth";
import { ArrowRight, Mail } from "lucide-react";
import { useState } from "react";

function EmployeeLogin() {
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  });


  const [rememberMe, setRememberMe] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(location.search.includes("expired=1") ? "Please sign in again." : "");

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));

    setError("");
  };

  async function handleSubmit(event) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await employeeApi("/login", "POST", { ...formData, email: formData.email.trim() });
      remember(result.access_token, rememberMe);
      location.replace("/employee/dashboard");
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <EmployeeAuth label="EMPLOYEE ACCESS" title="Employee sign in"
      description="Use your work email and password to continue.">
      <form className="admin-login-form" onSubmit={handleSubmit}>
        <div className="admin-login-field">
          <label htmlFor="employee-email">Work email</label>
          <div className="admin-login-input-wrapper">
            <Mail className="admin-input-icon" size={17} />
            <input id="employee-email" type="email" name="email" placeholder="name@company.com"
              autoComplete="email" value={formData.email} onChange={handleChange} required />
          </div>
        </div>
        <PasswordField login name="password" label="Password" value={formData.password} onChange={handleChange} />
        <label className="staff-remember">
          <input type="checkbox" checked={rememberMe} onChange={event => setRememberMe(event.target.checked)} />
          Remember me
        </label>
        <AuthError error={error} />
        <button type="submit" className="admin-login-submit" disabled={busy}>
          <span>{busy ? "Signing in…" : "Sign In"}</span><ArrowRight size={17} />
        </button>
      </form>
    </EmployeeAuth>
  );
}

export default EmployeeLogin;

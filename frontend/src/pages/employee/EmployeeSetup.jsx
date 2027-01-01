import { EmployeeAuth, PasswordField, AuthError } from "./EmployeeAuth";
import { ArrowRight, CheckCircle2 } from "lucide-react";
import { useEffect, useState } from "react";
import {
  completeEmployeePasswordSetup,
  getEmployeeSetupDetails,
} from "../../services/api";

import "./EmployeeSetup.css";

function EmployeeSetup() {
  const [formData, setFormData] = useState({
    password: "",
    confirmPassword: "",
  });

  const [employee, setEmployee] = useState(null);
  const [token] = useState(() => new URLSearchParams(
    window.location.hash.slice(1) || window.location.search
  ).get("token"));
  const [error, setError] = useState(token ? "" : "The setup link is missing its security token.");
  const [loading, setLoading] = useState(Boolean(token));
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    async function loadEmployeeDetails() {
      try {
        const data = await getEmployeeSetupDetails(token);

        if (!cancelled) {
          setEmployee(data);
        }
      } catch (err) {
        if (!cancelled) {
          setError(
            err.message ||
              "This setup link is invalid or has expired."
          );
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    loadEmployeeDetails();

    return () => {
      cancelled = true;
    };
  }, [token]);

  const handleChange = (event) => {
    const { name, value } = event.target;

    setFormData((current) => ({
      ...current,
      [name]: value,
    }));

    setError("");
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const { password, confirmPassword } = formData;

    if (password.length < 8 || password.length > 128) {
      setError("Password must be between 8 and 128 characters.");
      return;
    }

    if (password !== confirmPassword) {
      setError("Password and confirm password do not match.");
      return;
    }

    if (!token || !employee) {
      setError("Please open a valid employee setup link.");
      return;
    }

    setSubmitting(true);

    try {
      await completeEmployeePasswordSetup(token, password);
      setSuccess(true);
    } catch (err) {
      setError(
        err.message ||
          "Unable to create your password. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (success) {
    return (
      <EmployeeAuth setup label="ACCOUNT ACTIVATED" title="You're all set."
        description="Your password is saved. Sign in with your work email to open your workspace.">
        <div className="employee-setup-success-card" role="status">
          <a className="admin-login-submit" href="/employee/login"><CheckCircle2 size={18} />Continue to sign in</a>
        </div>
      </EmployeeAuth>
    );
  }

  if (loading || !employee) {
    return (
      <EmployeeAuth setup label="ACCOUNT SETUP" title={loading ? "Checking invitation…" : "Invitation unavailable"}
        description={loading ? "Verifying your work email." : "Ask your administrator to resend your invitation."}>
        <AuthError error={error} />
      </EmployeeAuth>
    );
  }

  return (
    <EmployeeAuth setup label="ACCOUNT SETUP" title="Create your password"
      description="Choose a password between 8 and 128 characters.">
      <form className="admin-login-form" onSubmit={handleSubmit}>
        <div className="staff-invite">
          <strong>{employee.name}</strong>
          <span>{employee.email}</span>
        </div>
        <PasswordField name="password" label="New password" value={formData.password} onChange={handleChange} />
        <PasswordField name="confirmPassword" label="Confirm password" value={formData.confirmPassword} onChange={handleChange} />
        <AuthError error={error} />
        <button className="admin-login-submit" type="submit" disabled={submitting}>
          <span>{submitting ? "Activating…" : "Activate account"}</span><ArrowRight size={17} />
        </button>
      </form>
    </EmployeeAuth>
  );
}

export default EmployeeSetup;

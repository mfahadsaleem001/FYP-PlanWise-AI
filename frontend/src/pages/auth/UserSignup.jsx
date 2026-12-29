import BrandMark from "../../components/common/BrandMark";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import "./Auth.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const USER_SIGNIN_PATH = "/auth/signin";
const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const parseApiError = async (response, fallback) => {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
      return data.detail[0].msg;
    }
    if (typeof data?.message === "string") return data.message;
  } catch {
    // Ignore non-JSON error responses
  }
  return fallback;
};

function UserSignup() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [error, setError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigateTo = (path) => {
    const currentUrl = window.location.pathname + window.location.search;
    if (path && path !== currentUrl) {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new CustomEvent("locationchange"));
    }
  };

  const validatePassword = (value) => {
    if (!value) return "Please create a password.";
    if (value.length < 8) return "Password must be at least 8 characters.";
    if (value.length > 128) return "Password is too long.";
    return "";
  };

  const handlePasswordChange = (event) => {
    const value = event.target.value;
    setPassword(value);
    if (error) setError("");

    setPasswordError(value.length > 0 ? validatePassword(value) : "");

    if (confirmPassword.length > 0 && value !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match.");
    } else {
      setConfirmPasswordError("");
    }
  };

  const handleConfirmPasswordChange = (event) => {
    const value = event.target.value;
    setConfirmPassword(value);
    if (error) setError("");

    if (value.length > 0 && value !== password) {
      setConfirmPasswordError("Passwords do not match.");
    } else {
      setConfirmPasswordError("");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (trimmedName.length < 2) {
      setError("Please enter your full name.");
      return;
    }

    if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
      setError("Please enter a valid email address.");
      return;
    }

    const passErr = validatePassword(password);
    if (passErr) {
      setPasswordError(passErr);
      return;
    }

    if (password !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: trimmedName,
          email: normalizedEmail,
          password,
        }),
      });

      if (!response.ok) {
        throw new Error(
          await parseApiError(response, "Could not create account.")
        );
      }

      navigateTo(USER_SIGNIN_PATH);
    } catch (err) {
      setError(err?.message || "Signup failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        <div className="auth-brand">
          <a
            href="/"
            className="auth-logo"
            onClick={(event) => {
              event.preventDefault();
              navigateTo("/");
            }}
          >
            <BrandMark className="auth-logo-mark" />
            <span className="auth-logo-text">
              PlanWise <span>AI</span>
            </span>
          </a>
        </div>

        <div className="auth-card">
          <div className="auth-header">
            <span className="auth-label">USER SIGNUP</span>
            <h1>
              Create your
              <span> PlanWise account.</span>
            </h1>
            <p>
              Create your account and start planning your software projects with
              intelligent analysis.
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="user-signup-name">Full Name</label>
              <input
                id="user-signup-name"
                type="text"
                autoComplete="name"
                placeholder="Enter your full name"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (error) setError("");
                }}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="user-signup-email">Email Address</label>
              <input
                id="user-signup-email"
                type="email"
                autoComplete="email"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => {
                  setEmail(event.target.value);
                  if (error) setError("");
                }}
                required
              />
            </div>

            <div className="form-group">
              <label htmlFor="user-signup-password">Password</label>
              <div className="auth-password-wrap">
                <input
                  id="user-signup-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Create your password (min 8 chars)"
                  value={password}
                  onChange={handlePasswordChange}
                  maxLength={128}
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? (
                    <EyeOff key="user-signup-pw-off" size={17} />
                  ) : (
                    <Eye key="user-signup-pw-on" size={17} />
                  )}
                </button>
              </div>
              {passwordError && (
                <p className="password-error">{passwordError}</p>
              )}
            </div>

            <div className="form-group">
              <label htmlFor="user-signup-confirm">Confirm Password</label>
              <div className="auth-password-wrap">
                <input
                  id="user-signup-confirm"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Confirm your password"
                  value={confirmPassword}
                  onChange={handleConfirmPasswordChange}
                  maxLength={128}
                  required
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={
                    showConfirmPassword
                      ? "Hide confirm password"
                      : "Show confirm password"
                  }
                  onClick={() => setShowConfirmPassword((prev) => !prev)}
                >
                  {showConfirmPassword ? (
                    <EyeOff key="user-signup-confirm-off" size={17} />
                  ) : (
                    <Eye key="user-signup-confirm-on" size={17} />
                  )}
                </button>
              </div>
              {confirmPasswordError && (
                <p className="password-error">{confirmPasswordError}</p>
              )}
            </div>

            {error && <p className="auth-error-banner">{error}</p>}

            <button
              type="submit"
              className="auth-submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Creating account..." : "Signup"}
              <span>→</span>
            </button>
          </form>

          <div className="auth-switch">
            <span>Already have an account?</span>
            <a
              href={USER_SIGNIN_PATH}
              onClick={(event) => {
                event.preventDefault();
                navigateTo(USER_SIGNIN_PATH);
              }}
            >
              Signin
            </a>
          </div>
        </div>

        <p className="auth-footer-note">
          Intelligent project estimation &amp; planning
        </p>
      </div>
    </div>
  );
}

export default UserSignup;
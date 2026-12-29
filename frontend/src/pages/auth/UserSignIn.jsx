import BrandMark from "../../components/common/BrandMark";
import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import "./Auth.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const FORGOT_PASSWORD_PATH = "/auth/forgot-password";
const USER_DASHBOARD_PATH = "/app/dashboard";
const USER_SIGNUP_PATH = "/auth/signup";
const USER_TOKEN_KEY = "planwise_user_token";
const USER_PROFILE_KEY = "planwise_user_profile";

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

function UserSignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [error, setError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const navigateTo = (path) => {
    const currentUrl = window.location.pathname + window.location.search;
    if (path && path !== currentUrl) {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new CustomEvent("locationchange"));
    }
  };

  const handleForgotPasswordClick = (event) => {
    event.preventDefault();
    const params = new URLSearchParams({ role: "user" });
    const normalizedEmail = email.trim().toLowerCase();
    if (normalizedEmail) {
      params.set("email", normalizedEmail);
    }
    navigateTo(`${FORGOT_PASSWORD_PATH}?${params.toString()}`);
  };

  const handlePasswordChange = (event) => {
    const value = event.target.value;
    setPassword(value);
    if (error) setError("");

    if (value.length > 0 && value.length < 4) {
      setPasswordError("Password is too short.");
    } else if (value.length > 128) {
      setPasswordError("Password is too long.");
    } else {
      setPasswordError("");
    }
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError("");

    const normalizedEmail = email.trim().toLowerCase();
    if (!normalizedEmail) {
      setError("Please enter your email address.");
      return;
    }

    if (!password) {
      setPasswordError("Please enter your password.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          password,
        }),
      });

      if (!response.ok) {
        throw new Error(
          await parseApiError(response, "Invalid email or password.")
        );
      }

      const data = await response.json();
      if (!data?.access_token) throw new Error("No sign-in token received.");
      const me = await fetch(API_BASE_URL + "/api/auth/me", {
        headers: { Authorization: "Bearer " + data.access_token },
        cache: "no-store",
      });
      if (!me.ok) throw new Error("Unable to verify the account.");
      const profile = await me.json();
      if (profile.role !== "user" || profile.status !== "active") {
        throw new Error("Please sign in with an active user account.");
      }
      localStorage.removeItem(USER_PROFILE_KEY);
      localStorage.setItem(USER_TOKEN_KEY, data.access_token);
      navigateTo(USER_DASHBOARD_PATH);
    } catch (err) {
      setError(err?.message || "Could not sign in.");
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
            <span className="auth-label">USER SIGNIN</span>
            <h1>
              Signin to
              <span> PlanWise.</span>
            </h1>
            <p>
              Continue planning and analyzing your software projects from one
              place.
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="form-group">
              <label htmlFor="user-signin-email">Email Address</label>
              <input
                id="user-signin-email"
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
              <div className="form-label-row">
                <label htmlFor="user-signin-password">Password</label>
                <a
                  href={`${FORGOT_PASSWORD_PATH}?role=user`}
                  className="forgot-password"
                  onClick={handleForgotPasswordClick}
                >
                  Forgot password?
                </a>
              </div>

              <div className="auth-password-wrap">
                <input
                  id="user-signin-password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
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
                    <EyeOff key="user-signin-off" size={17} />
                  ) : (
                    <Eye key="user-signin-on" size={17} />
                  )}
                </button>
              </div>

              {passwordError && (
                <p className="password-error">{passwordError}</p>
              )}
              {error && <p className="auth-error-banner">{error}</p>}
            </div>

            <button
              type="submit"
              className="auth-submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? "Signing in..." : "Signin"}
              <span>→</span>
            </button>
          </form>

          <div className="auth-switch">
            <span>Don&apos;t have an account?</span>
            <a
              href={USER_SIGNUP_PATH}
              onClick={(event) => {
                event.preventDefault();
                navigateTo(USER_SIGNUP_PATH);
              }}
            >
              Create an account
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

export default UserSignIn;
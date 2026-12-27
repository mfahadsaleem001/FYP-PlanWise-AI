import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import "./Auth.css";

const FORGOT_PASSWORD_PATH = "/auth/forgot-password";

function SignIn() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [passwordError, setPasswordError] = useState("");

  const navigateTo = (path) => {
    const currentUrl = window.location.pathname + window.location.search;
    if (path && path !== currentUrl) {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new Event("locationchange"));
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

    if (value.length > 0 && value.length < 4) {
      setPasswordError("Password is too short");
    } else if (value.length > 12) {
      setPasswordError("Password is too long");
    } else {
      setPasswordError("");
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();

    if (password.length < 4) {
      setPasswordError("Password is too short");
      return;
    }

    if (password.length > 12) {
      setPasswordError("Password is too long");
      return;
    }

    setPasswordError("");

    // Backend authentication will be connected later.
  };

  return (
    <div className="auth-page">
      <div className="auth-container">
        {/* BRAND */}
        <div className="auth-brand">
          <a
            href="/"
            className="auth-logo"
            onClick={(event) => {
              event.preventDefault();
              navigateTo("/");
            }}
          >
            <span className="auth-logo-mark">P</span>

            <span className="auth-logo-text">
              PlanWise <span>AI</span>
            </span>
          </a>
        </div>

        {/* SIGNIN CARD */}
        <div className="auth-card">
          <div className="auth-header">
            <span className="auth-label">WELCOME BACK</span>

            <h1>
              Signin to
              <span> PlanWise.</span>
            </h1>

            <p>
              Continue planning and analyzing your software projects from one
              place.
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {/* EMAIL */}
            <div className="form-group">
              <label htmlFor="email">Email Address</label>

              <input
                id="email"
                type="email"
                autoComplete="email"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>

            {/* PASSWORD */}
            <div className="form-group">
              <div className="form-label-row">
                <label htmlFor="password">Password</label>

                <a
                  href={`${FORGOT_PASSWORD_PATH}?role=user`}
                  className="forgot-password"
                  onClick={handleForgotPasswordClick}
                >
                  Forgot password?
                </a>
              </div>

              <div
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                }}
              >
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  value={password}
                  onChange={handlePasswordChange}
                  maxLength={12}
                  required
                  style={{ width: "100%", paddingRight: "42px" }}
                />

                <button
                  type="button"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  style={{
                    position: "absolute",
                    right: "10px",
                    background: "none",
                    border: "none",
                    padding: "4px",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    color: "inherit",
                  }}
                >
                  {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                </button>
              </div>

              {passwordError && (
                <p className="password-error">{passwordError}</p>
              )}
            </div>

            {/* SIGNIN BUTTON */}
            <button type="submit" className="auth-submit">
              Signin
              <span>→</span>
            </button>
          </form>

          {/* SIGNUP */}
          <div className="auth-switch">
            <span>Don&apos;t have an account?</span>

            <a
              href="/signup"
              onClick={(event) => {
                event.preventDefault();
                navigateTo("/signup");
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

export default SignIn;
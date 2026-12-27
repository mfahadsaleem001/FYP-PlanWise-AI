import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import "./Auth.css";

function Signup() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");

  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [hoveredToggle, setHoveredToggle] = useState(null); // "password" | "confirm" | null

  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");

  const navigateTo = (path) => {
    const currentUrl = window.location.pathname + window.location.search;
    if (path && path !== currentUrl) {
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new CustomEvent("locationchange"));
    }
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

    if (confirmPassword.length > 0 && value !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match");
    } else {
      setConfirmPasswordError("");
    }
  };

  const handleConfirmPasswordChange = (event) => {
    const value = event.target.value;

    setConfirmPassword(value);

    if (value !== password) {
      setConfirmPasswordError("Passwords do not match");
    } else {
      setConfirmPasswordError("");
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

    if (password !== confirmPassword) {
      setConfirmPasswordError("Passwords do not match");
      return;
    }

    setPasswordError("");
    setConfirmPasswordError("");

    // Backend signup will be connected later.
  };

  const getToggleStyle = (key) => {
    const isHovered = hoveredToggle === key;
    return {
      position: "absolute",
      right: "10px",
      top: "50%",
      transform: isHovered ? "translateY(-50%) scale(1.05)" : "translateY(-50%)",
      width: "32px",
      height: "32px",
      background: isHovered ? "rgba(110, 93, 93, 0.08)" : "none",
      border: "none",
      borderRadius: "8px",
      padding: 0,
      cursor: "pointer",
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      color: isHovered ? "#2B2121" : "#6E5D5D",
      transition:
        "color 0.18s ease, background-color 0.18s ease, transform 0.18s ease",
    };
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

        {/* SIGNUP CARD */}
        <div className="auth-card">
          <div className="auth-header">
            <span className="auth-label">GET STARTED</span>

            <h1>
              Create your
              <span> PlanWise account.</span>
            </h1>

            <p>
              Create your account and start planning your software projects with
              intelligent analysis.
            </p>
          </div>

          <form className="auth-form" onSubmit={handleSubmit}>
            {/* FULL NAME */}
            <div className="form-group">
              <label htmlFor="name">Full Name</label>

              <input
                id="name"
                type="text"
                placeholder="Enter your full name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                required
              />
            </div>

            {/* EMAIL */}
            <div className="form-group">
              <label htmlFor="email">Email Address</label>

              <input
                id="email"
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </div>

            {/* PASSWORD */}
            <div className="form-group">
              <label htmlFor="password">Password</label>

              <div
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                }}
              >
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Create your password"
                  value={password}
                  onChange={handlePasswordChange}
                  maxLength={13}
                  required
                  style={{ width: "100%", paddingRight: "44px" }}
                />

                <button
                  type="button"
                  className="auth-password-toggle"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                  onClick={() => setShowPassword((prev) => !prev)}
                  onMouseEnter={() => setHoveredToggle("password")}
                  onMouseLeave={() => setHoveredToggle(null)}
                  style={getToggleStyle("password")}
                >
                  {showPassword ? (
                    <EyeOff key="signup-pw-off" size={17} />
                  ) : (
                    <Eye key="signup-pw-on" size={17} />
                  )}
                </button>
              </div>

              {passwordError && (
                <p className="password-error">{passwordError}</p>
              )}
            </div>

            {/* CONFIRM PASSWORD */}
            <div className="form-group">
              <label htmlFor="confirmPassword">Confirm Password</label>

              <div
                style={{
                  position: "relative",
                  display: "flex",
                  alignItems: "center",
                  width: "100%",
                }}
              >
                <input
                  id="confirmPassword"
                  type={showConfirmPassword ? "text" : "password"}
                  autoComplete="new-password"
                  placeholder="Confirm your password"
                  value={confirmPassword}
                  onChange={handleConfirmPasswordChange}
                  maxLength={13}
                  required
                  style={{ width: "100%", paddingRight: "44px" }}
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
                  onMouseEnter={() => setHoveredToggle("confirm")}
                  onMouseLeave={() => setHoveredToggle(null)}
                  style={getToggleStyle("confirm")}
                >
                  {showConfirmPassword ? (
                    <EyeOff key="signup-confirm-off" size={17} />
                  ) : (
                    <Eye key="signup-confirm-on" size={17} />
                  )}
                </button>
              </div>

              {confirmPasswordError && (
                <p className="password-error">{confirmPasswordError}</p>
              )}
            </div>

            {/* SIGNUP BUTTON */}
            <button type="submit" className="auth-submit">
              Signup
              <span>→</span>
            </button>
          </form>

          {/* SIGNIN */}
          <div className="auth-switch">
            <span>Already have an account?</span>

            <a
              href="/auth/signin"
              onClick={(event) => {
                event.preventDefault();
                navigateTo("/auth/signin");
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

export default Signup;
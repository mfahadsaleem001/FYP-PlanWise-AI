import BrandMark from "../../components/common/BrandMark";
import { useEffect, useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import "./Auth.css";

const API_BASE_URL =
  import.meta.env.VITE_API_URL || "http://127.0.0.1:8000";

const ADMIN_EXPIRED_NOTICE_KEY = "planwise-admin-expired";

const isValidEmail = (value) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

const readQueryParams = () => {
  if (typeof window === "undefined") {
    return { role: "user", email: "" };
  }
  try {
    const params = new URLSearchParams(window.location.search);
    return {
      role: (params.get("role") || "user").trim().toLowerCase(),
      email: (params.get("email") || "").trim().toLowerCase(),
    };
  } catch {
    return { role: "user", email: "" };
  }
};

const clearStaleAdminNotice = () => {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(ADMIN_EXPIRED_NOTICE_KEY);
    sessionStorage.removeItem("planwise-admin-auth");
  } catch {
    // Ignore storage access restrictions
  }
};

const parseApiError = async (response, fallback) => {
  try {
    const data = await response.json();
    if (typeof data?.detail === "string") return data.detail;
    if (Array.isArray(data?.detail) && data.detail[0]?.msg) {
      return data.detail[0].msg;
    }
    if (typeof data?.message === "string") return data.message;
  } catch {
    // Ignore non-JSON error body
  }
  return fallback;
};

function ForgotPassword() {
  const initialQuery = useMemo(() => readQueryParams(), []);

  const [role, setRole] = useState(initialQuery.role);
  const [step, setStep] = useState(1); // 1: Email, 2: OTP, 3: New Password, 4: Done

  const [email, setEmail] = useState(initialQuery.email);
  const [otp, setOtp] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [otpVerified, setOtpVerified] = useState(false);

  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  const [info, setInfo] = useState("");
  const [error, setError] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [confirmPasswordError, setConfirmPasswordError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    clearStaleAdminNotice();

    const syncFromLocation = () => {
      clearStaleAdminNotice();
      const next = readQueryParams();
      setRole(next.role);
      if (next.email) {
        setEmail(next.email);
      }
      setStep(1);
      setOtp("");
      setResetToken("");
      setOtpVerified(false);
      setPassword("");
      setConfirmPassword("");
      setShowPassword(false);
      setShowConfirmPassword(false);
      setInfo("");
      setError("");
      setPasswordError("");
      setConfirmPasswordError("");
    };

    window.addEventListener("popstate", syncFromLocation);
    window.addEventListener("locationchange", syncFromLocation);
    return () => {
      window.removeEventListener("popstate", syncFromLocation);
      window.removeEventListener("locationchange", syncFromLocation);
    };
  }, []);

  const isAdminFlow = role === "admin";
  const signInPath = isAdminFlow ? "/admin/login" : "/auth/signin";
  const normalizedEmail = email.trim().toLowerCase();

  const navigateTo = (path) => {
    const currentUrl = window.location.pathname + window.location.search;
    if (path && path !== currentUrl) {
      clearStaleAdminNotice();
      window.history.pushState(null, "", path);
      window.dispatchEvent(new PopStateEvent("popstate"));
      window.dispatchEvent(new CustomEvent("locationchange"));
    }
  };

  const validatePasswords = (nextPass, nextConfirm) => {
    let passErr = "";
    let confirmErr = "";

    if (nextPass.length < 8) {
      passErr = "Password must be at least 8 characters.";
    } else if (nextPass.length > 128) {
      passErr = "Password is too long.";
    }

    if (nextConfirm.length > 0 && nextPass !== nextConfirm) {
      confirmErr = "Passwords do not match.";
    }

    setPasswordError(passErr);
    setConfirmPasswordError(confirmErr);
    return !passErr && nextPass === nextConfirm;
  };

  const handleSendOtp = async (event) => {
    event.preventDefault();
    setError("");
    setInfo("");

    if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
      setError("Please enter a valid registered email address.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/forgot-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          role: isAdminFlow ? "admin" : "user",
        }),
      });

      if (!response.ok) {
        throw new Error(
          await parseApiError(
            response,
            "Could not send OTP to this email address."
          )
        );
      }

      const data = await response.json().catch(() => ({}));
      if (data?.reset_token) {
        setResetToken(String(data.reset_token));
      }

      setOtp("");
      setOtpVerified(false);
      setInfo(
        `If an account exists for ${normalizedEmail}, a verification OTP has been sent.`
      );
      setStep(2);
    } catch (err) {
      setError(err?.message || "Failed to send OTP.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleVerifyOtp = async (event) => {
    event.preventDefault();
    setError("");
    setInfo("");

    if (otp.length < 4) {
      setError("Please enter the verification OTP sent to your email.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(
        `${API_BASE_URL}/api/auth/verify-reset-code`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            email: normalizedEmail,
            code: otp,
            role: isAdminFlow ? "admin" : "user",
          }),
        }
      );

      if (!response.ok) {
        throw new Error(
          await parseApiError(response, "Invalid or expired OTP.")
        );
      }

      const data = await response.json().catch(() => ({}));
      if (data?.reset_token) {
        setResetToken(String(data.reset_token));
      }

      setOtpVerified(true);
      setStep(3);
    } catch (err) {
      setError(err?.message || "OTP verification failed.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetPassword = async (event) => {
    event.preventDefault();
    setError("");

    if (!otpVerified && !resetToken) {
      setError("Please verify your OTP first.");
      setStep(2);
      return;
    }

    if (!validatePasswords(password, confirmPassword)) {
      if (!confirmPassword) {
        setConfirmPasswordError("Please confirm your new password.");
      }
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/auth/reset-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: normalizedEmail,
          code: otp,
          reset_token: resetToken || undefined,
          new_password: password,
          role: isAdminFlow ? "admin" : "user",
        }),
      });

      if (!response.ok) {
        throw new Error(
          await parseApiError(response, "Could not reset password.")
        );
      }

      setPassword("");
      setConfirmPassword("");
      setOtp("");
      setResetToken("");
      setOtpVerified(false);
      setStep(4);
    } catch (err) {
      setError(err?.message || "Failed to reset password.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const toggleBtnStyle = {
    position: "absolute",
    right: "10px",
    top: "50%",
    transform: "translateY(-50%)",
    width: "32px",
    height: "32px",
    background: "none",
    border: "none",
    borderRadius: "8px",
    padding: 0,
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    color: "#6E5D5D",
    transition: "color 0.18s ease, background-color 0.18s ease",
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

        {step === 1 && (
          <div className="auth-card">
            <div className="auth-header">
              <span className="auth-label">
                {isAdminFlow ? "ADMIN OTP RECOVERY" : "PASSWORD RECOVERY"}
              </span>
              <h1>
                Forgot your
                <span> password?</span>
              </h1>
              <p>
                Enter the registered{" "}
                {isAdminFlow ? "administrator " : "account "}
                email address to receive a verification OTP.
              </p>
            </div>

            <form className="auth-form" onSubmit={handleSendOtp} noValidate>
              <div className="form-group">
                <label htmlFor="email">Email Address</label>
                <input
                  id="email"
                  type="email"
                  autoComplete="email"
                  placeholder={
                    isAdminFlow
                      ? "mfahadsaleem001@gmail.com"
                      : "Enter your registered email"
                  }
                  value={email}
                  onChange={(event) => {
                    setEmail(event.target.value);
                    if (error) setError("");
                  }}
                  required
                />
                {error && <p className="password-error">{error}</p>}
              </div>

              <button
                type="submit"
                className="auth-submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Sending OTP..." : "Send OTP"}
                <span>→</span>
              </button>
            </form>

            <div className="auth-switch">
              <span>Remember your password?</span>
              <a
                href={signInPath}
                onClick={(event) => {
                  event.preventDefault();
                  navigateTo(signInPath);
                }}
              >
                {isAdminFlow ? "Admin Signin" : "Signin"}
              </a>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="auth-card">
            <div className="auth-header">
              <span className="auth-label">VERIFY OTP</span>
              <h1>
                Enter your
                <span> OTP.</span>
              </h1>
              <p>
                Verification code sent to <strong>{normalizedEmail}</strong>.
              </p>
            </div>

            <form className="auth-form" onSubmit={handleVerifyOtp} noValidate>
              <div className="form-group">
                <label htmlFor="otp">Verification OTP</label>
                <input
                  id="otp"
                  type="text"
                  inputMode="numeric"
                  placeholder="Enter 6-digit or 4-digit OTP"
                  value={otp}
                  onChange={(event) => {
                    const cleaned = event.target.value
                      .replace(/\D/g, "")
                      .slice(0, 6);
                    setOtp(cleaned);
                    if (error) setError("");
                  }}
                  maxLength={6}
                  required
                />
                {info && !error && <p className="auth-info-note">{info}</p>}
                {error && <p className="password-error">{error}</p>}
              </div>

              <button
                type="submit"
                className="auth-submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Verifying..." : "Verify OTP"}
                <span>→</span>
              </button>
            </form>

            <div className="auth-switch">
              <span>Wrong email or need resend?</span>
              <button
                type="button"
                className="forgot-password"
                disabled={isSubmitting}
                onClick={() => {
                  setError("");
                  setInfo("");
                  setStep(1);
                }}
              >
                Change email
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="auth-card">
            <div className="auth-header">
              <span className="auth-label">NEW PASSWORD</span>
              <h1>
                Create a
                <span> new password.</span>
              </h1>
              <p>
                OTP verified for <strong>{normalizedEmail}</strong>. Set your
                new password below.
              </p>
            </div>

            <form
              className="auth-form"
              onSubmit={handleResetPassword}
              noValidate
            >
              <div className="form-group">
                <label htmlFor="newPassword">New Password</label>
                <div
                  style={{
                    position: "relative",
                    display: "flex",
                    alignItems: "center",
                    width: "100%",
                  }}
                >
                  <input
                    id="newPassword"
                    type={showPassword ? "text" : "password"}
                    autoComplete="new-password"
                    placeholder="Enter new password (min 8 chars)"
                    value={password}
                    onChange={(event) => {
                      const val = event.target.value;
                      setPassword(val);
                      setError("");
                      validatePasswords(val, confirmPassword);
                    }}
                    maxLength={128}
                    required
                    style={{ width: "100%", paddingRight: "44px" }}
                  />
                  <button
                    type="button"
                    className="auth-password-toggle"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    onClick={() => setShowPassword((prev) => !prev)}
                    style={toggleBtnStyle}
                  >
                    {showPassword ? (
                      <EyeOff key="fp-new-off" size={17} />
                    ) : (
                      <Eye key="fp-new-on" size={17} />
                    )}
                  </button>
                </div>
                {passwordError && (
                  <p className="password-error">{passwordError}</p>
                )}
              </div>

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
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(event) => {
                      const val = event.target.value;
                      setConfirmPassword(val);
                      setError("");
                      validatePasswords(password, val);
                    }}
                    maxLength={128}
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
                    style={toggleBtnStyle}
                  >
                    {showConfirmPassword ? (
                      <EyeOff key="fp-confirm-off" size={17} />
                    ) : (
                      <Eye key="fp-confirm-on" size={17} />
                    )}
                  </button>
                </div>
                {confirmPasswordError && (
                  <p className="password-error">{confirmPasswordError}</p>
                )}
              </div>

              {error && <p className="password-error">{error}</p>}

              <button
                type="submit"
                className="auth-submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? "Resetting..." : "Reset Password"}
                <span>→</span>
              </button>
            </form>
          </div>
        )}

        {step === 4 && (
          <div className="auth-card">
            <div className="auth-header">
              <span className="auth-label">PASSWORD UPDATED</span>
              <h1>
                Password
                <span> reset successfully.</span>
              </h1>
              <p>
                Your password has been updated. You can now sign in with your
                new password.
              </p>
            </div>

            <a
              href={signInPath}
              className="auth-submit"
              onClick={(event) => {
                event.preventDefault();
                navigateTo(signInPath);
              }}
            >
              {isAdminFlow ? "Go to Admin Signin" : "Go to Signin"}
              <span>→</span>
            </a>
          </div>
        )}

        <p className="auth-footer-note">
          Intelligent project estimation &amp; planning
        </p>
      </div>
    </div>
  );
}

export default ForgotPassword;
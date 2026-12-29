import React, { useEffect, useRef, useState } from "react";
import "./App.css";

// ============================================================
// COMMON / LANDING COMPONENTS
// ============================================================

import Navbar from "./components/common/Navbar";
import HeroSection from "./components/common/HeroSection";
import HowItWorks from "./components/common/HowItWorks";
import Capabilities from "./components/common/Capabilities";
import WhyPlanwise from "./components/common/WhyPlanwise";
import FAQ from "./components/common/FAQ";
import FinalCTA from "./components/common/FinalCTA";
import Footer from "./components/common/Footer";
import ToastProvider from "./components/common/ToastProvider";

// ============================================================
// AUTHENTICATION
// ============================================================

import UserSignIn from "./pages/auth/UserSignIn";
import UserSignup from "./pages/auth/UserSignup";
import ForgotPassword from "./pages/auth/ForgotPassword";

// ============================================================
// ADMIN PANEL
// ============================================================

import AdminRoutes from "./routes/AdminRoutes";

// ============================================================
// EMPLOYEE PANEL
// ============================================================

import EmployeeLayout from "./layouts/EmployeeLayout";
import EmployeeDashboard from "./pages/employee/EmployeeDashboard";
import EmployeeProjects from "./pages/employee/EmployeeProjects";
import EmployeeCalendar from "./pages/employee/EmployeeCalendar";
import EmployeeProjectDetails from "./pages/employee/EmployeeProjectDetails";
import EmployeeTeam from "./pages/employee/EmployeeTeam";
import EmployeeMessages from "./pages/employee/EmployeeMessages";
import EmployeeNotifications from "./pages/employee/EmployeeNotifications";
import EmployeeProfile from "./pages/employee/EmployeeProfile";
import EmployeeSettings from "./pages/employee/EmployeeSettings";
import EmployeeLogin from "./pages/employee/EmployeeLogin";
import EmployeeSetup from "./pages/employee/EmployeeSetup";
import EmployeeForgotPassword from "./pages/employee/EmployeeForgotPassword";
import EmployeeResetPassword from "./pages/employee/EmployeeResetPassword";

// ============================================================
// USER APP
// ============================================================

import Dashboard from "./pages/app/Dashboard";
import AppLayout from "./layouts/AppLayout";
import NewEstimate from "./pages/app/NewEstimate";
import Projects from "./pages/app/Projects";
import ProjectDetails from "./pages/app/ProjectDetails";
import Risks from "./pages/app/Risks";
import Recommendations from "./pages/app/Recommendations";
import Reports from "./pages/app/Reports";
import Notifications from "./pages/app/Notifications";
import Profile from "./pages/app/Profile";
import Settings from "./pages/app/Settings";

const normalizePath = (rawPath) => {
  if (!rawPath || rawPath === "/") return "/";
  return rawPath.replace(/\/+$/, "") || "/";
};

const readLocationSnapshot = () => {
  if (typeof window === "undefined") {
    return { path: "/", search: "" };
  }
  return {
    path: normalizePath(window.location.pathname),
    search: window.location.search || "",
  };
};

class RouteErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, errorMessage: "" };
  }

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      errorMessage: error?.message || "Unexpected rendering error",
    };
  }

  componentDidCatch(error, info) {
    console.error("Route render error:", error, info);
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, errorMessage: "" });
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="auth-page">
          <div className="auth-container">
            <div className="auth-card">
              <div className="auth-header">
                <span className="auth-label">RECOVERY</span>
                <h1>
                  Page could not <span>load.</span>
                </h1>
                <p>{this.state.errorMessage}</p>
              </div>
              <button
                type="button"
                className="auth-submit"
                onClick={() => {
                  this.setState({ hasError: false, errorMessage: "" });
                  window.location.reload();
                }}
              >
                Reload Page <span>→</span>
              </button>
            </div>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}

// Patch history once at module load so pushState/replaceState always notify listeners
if (typeof window !== "undefined" && !window.__planwiseHistoryPatched) {
  window.__planwiseHistoryPatched = true;

  const originalPushState = window.history.pushState.bind(window.history);
  const originalReplaceState = window.history.replaceState.bind(window.history);

  const notifyLocationChange = () => {
    window.dispatchEvent(new CustomEvent("locationchange"));
  };

  window.history.pushState = (...args) => {
    originalPushState(...args);
    notifyLocationChange();
  };

  window.history.replaceState = (...args) => {
    originalReplaceState(...args);
    notifyLocationChange();
  };
}

// ============================================================
// LANDING PAGE (WITH SCROLL REVEAL)
// ============================================================

function LandingPage() {
  const mainRef = useRef(null);

  useEffect(() => {
    const root = mainRef.current;
    if (!root) return;

    const targets = Array.from(root.querySelectorAll(":scope > section"));
    targets.forEach((section, index) => {
      if (index === 0) return; // HeroSection animates immediately on mount
      section.classList.add("reveal-on-scroll");
    });

    const prefersReducedMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (prefersReducedMotion || typeof IntersectionObserver === "undefined") {
      targets.forEach((section) => section.classList.add("is-visible"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0.12,
        rootMargin: "0px 0px -40px 0px",
      }
    );

    targets.slice(1).forEach((section) => observer.observe(section));

    return () => observer.disconnect();
  }, []);

  const navigateTo = (path) => {
    if (!path || typeof window === "undefined") return;
    const nextPath = normalizePath(path);
    if (nextPath !== normalizePath(window.location.pathname)) {
      window.history.pushState(null, "", nextPath);
      window.dispatchEvent(new CustomEvent("locationchange"));
    }
  };

  const scrollToHowItWorks = () => {
    const el =
      document.getElementById("how-it-works") ||
      document.querySelector(".how-it-works-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <div className="app-container">
      <Navbar />

      <main ref={mainRef}>
        <HeroSection
          onCreateEstimate={() => navigateTo("/auth/signup")}
          onExploreHowItWorks={scrollToHowItWorks}
        />
        <HowItWorks />
        <Capabilities />
        <WhyPlanwise />
        <FAQ />
        <FinalCTA />
      </main>

      <Footer />
    </div>
  );
}

// ============================================================
// APP CONTENT
// ============================================================

function AppContent() {
  const [locationState, setLocationState] = useState(readLocationSnapshot);

  useEffect(() => {
    const handleLocationChange = () => {
      const next = readLocationSnapshot();

      setLocationState((prev) =>
        prev.path === next.path && prev.search === next.search ? prev : next
      );
      window.scrollTo(0, 0);
    };

    handleLocationChange();

    window.addEventListener("popstate", handleLocationChange);
    window.addEventListener("locationchange", handleLocationChange);

    return () => {
      window.removeEventListener("popstate", handleLocationChange);
      window.removeEventListener("locationchange", handleLocationChange);
    };
  }, []);

  const { path, search } = locationState;

  // ==========================================================
  // AUTHENTICATION (checked before /admin prefix guards)
  // ==========================================================

  if (path === "/auth/signin") {
    return <UserSignIn key={`user-signin${search}`} />;
  }

  if (path === "/auth/signup" || path === "/signup") {
    return <UserSignup key={`user-signup${search}`} />;
  }

  if (path === "/auth/forgot-password" || path === "/forgot-password") {
    return <ForgotPassword key={`forgot${search}`} />;
  }

  // ==========================================================
  // ADMIN PANEL
  // ==========================================================

  if (path.startsWith("/admin")) {
    return <AdminRoutes key={path + search} />;
  }

  // ==========================================================
  // EMPLOYEE PANEL
  // ==========================================================

  if (
    path.startsWith("/employee/projects/") &&
    path !== "/employee/projects"
  ) {
    return (
      <EmployeeLayout>
        <EmployeeProjectDetails />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/login") {
    return <EmployeeLogin />;
  }

  if (path === "/employee/forgot-password") {
    return <EmployeeForgotPassword key={search} />;
  }

  if (path.startsWith("/employee/setup")) {
    return <EmployeeSetup />;
  }

  if (path === "/employee/dashboard") {
    return (
      <EmployeeLayout>
        <EmployeeDashboard />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/projects") {
    return (
      <EmployeeLayout>
        <EmployeeProjects />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/calendar") {
    return (
      <EmployeeLayout>
        <EmployeeCalendar />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/team") {
    return (
      <EmployeeLayout>
        <EmployeeTeam />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/messages") {
    return (
      <EmployeeLayout>
        <EmployeeMessages />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/notifications") {
    return (
      <EmployeeLayout>
        <EmployeeNotifications />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/profile") {
    return (
      <EmployeeLayout>
        <EmployeeProfile />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/settings") {
    return (
      <EmployeeLayout>
        <EmployeeSettings />
      </EmployeeLayout>
    );
  }

  if (path === "/employee/reset-password") {
    return <EmployeeResetPassword key={search} />;
  }

  // ==========================================================
  // USER APP
  // ==========================================================

  if (path === "/app/dashboard") {
    return (
      <AppLayout>
        <Dashboard />
      </AppLayout>
    );
  }

  if (path === "/app/estimate/new") {
    return (
      <AppLayout>
        <NewEstimate />
      </AppLayout>
    );
  }

  if (path === "/app/projects") {
    return (
      <AppLayout>
        <Projects />
      </AppLayout>
    );
  }

  if (path.startsWith("/app/projects/")) {
    return (
      <AppLayout>
        <ProjectDetails />
      </AppLayout>
    );
  }

  if (path === "/app/risks") {
    return (
      <AppLayout>
        <Risks />
      </AppLayout>
    );
  }

  if (path === "/app/recommendations") {
    return (
      <AppLayout>
        <Recommendations />
      </AppLayout>
    );
  }

  if (path === "/app/reports") {
    return (
      <AppLayout>
        <Reports />
      </AppLayout>
    );
  }

  if (path === "/app/notifications") {
    return (
      <AppLayout>
        <Notifications />
      </AppLayout>
    );
  }

  if (path === "/app/profile") {
    return (
      <AppLayout>
        <Profile />
      </AppLayout>
    );
  }

  if (path === "/app/settings") {
    return (
      <AppLayout>
        <Settings />
      </AppLayout>
    );
  }

  // ==========================================================
  // LANDING PAGE
  // ==========================================================

  return <LandingPage />;
}

function App() {
  const [routeKey, setRouteKey] = useState(() => {
    const snap = readLocationSnapshot();
    return `${snap.path}${snap.search}`;
  });

  useEffect(() => {
    const syncKey = () => {
      const snap = readLocationSnapshot();
      setRouteKey(`${snap.path}${snap.search}`);
    };

    window.addEventListener("popstate", syncKey);
    window.addEventListener("locationchange", syncKey);
    return () => {
      window.removeEventListener("popstate", syncKey);
      window.removeEventListener("locationchange", syncKey);
    };
  }, []);

  return (
    <ToastProvider>
      <RouteErrorBoundary resetKey={routeKey}>
        <AppContent />
      </RouteErrorBoundary>
    </ToastProvider>
  );
}

export default App;
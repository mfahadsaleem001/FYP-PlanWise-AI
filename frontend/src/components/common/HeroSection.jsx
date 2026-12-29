function HeroSection({ onCreateEstimate, onExploreHowItWorks }) {
  const handleCreateEstimate = () => {
    if (typeof onCreateEstimate === "function") {
      onCreateEstimate();
      return;
    }
    if (typeof window !== "undefined") {
      window.history.pushState(null, "", "/auth/signup");
      window.dispatchEvent(new CustomEvent("locationchange"));
    }
  };

  const handleExplore = () => {
    if (typeof onExploreHowItWorks === "function") {
      onExploreHowItWorks();
      return;
    }
    const el =
      document.getElementById("how-it-works") ||
      document.querySelector(".how-it-works-section");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  return (
    <section className="hero-section lp-luxury-stage" aria-label="Hero">
      <div className="hero-mesh" aria-hidden="true" />
      <div className="hero-grid-overlay" aria-hidden="true" />
      <div className="hero-ambient hero-ambient--gold" aria-hidden="true" />
      <div className="hero-ambient hero-ambient--maroon" aria-hidden="true" />

      <div className="hero-container">
        <div className="hero-content">
          <span className="hero-eyebrow hero-anim hero-anim-1">
            <span className="hero-eyebrow-dot" aria-hidden="true" />
            Intelligent Project Planning
          </span>

          <h1 className="hero-title hero-anim hero-anim-2">
            Turn Your Software Idea Into a
            <span className="hero-title-gradient"> Smarter Project Plan.</span>
          </h1>

          <p className="hero-description hero-anim hero-anim-3">
            PlanWise AI analyzes your project idea and provides
            intelligent estimates, risk insights, and planning
            recommendations to help you make better project decisions.
          </p>

          <div className="hero-actions hero-anim hero-anim-4">
            <button
              type="button"
              className="btn-primary hero-btn-sheen"
              onClick={handleCreateEstimate}
            >
              Create New Estimate
              <span className="hero-btn-arrow" aria-hidden="true">
                →
              </span>
            </button>

            <button
              type="button"
              className="btn-secondary hero-btn-lift"
              onClick={handleExplore}
            >
              Explore How It Works
            </button>
          </div>

          <div className="hero-note hero-anim hero-anim-5">
            <span className="hero-note-check" aria-hidden="true">
              ✓
            </span>
            Simple input. Intelligent analysis. Complete planning.
          </div>
        </div>

        <div className="hero-visual hero-anim hero-anim-3">
          <div className="hero-orbit-ring" aria-hidden="true" />

          <div className="hero-float-pill hero-float-pill--top" aria-hidden="true">
            <span className="pill-dot" />
            Risk Engine Active
          </div>

          <div className="hero-panel hero-panel--luxury">
            <div className="hero-panel-header">
              <div>
                <span className="hero-panel-label">
                  Project Overview
                </span>

                <h3>
                  AI Project Analysis
                </h3>
              </div>

              <span className="badge badge-success hero-badge-pulse">
                Ready
              </span>
            </div>

            <div className="hero-project">
              <span className="hero-project-label">
                Project Type
              </span>

              <strong>
                AI / Machine Learning
              </strong>
            </div>

            <div className="hero-metrics">
              <div className="hero-metric">
                <span>Estimated Effort</span>
                <strong>1,240 hrs</strong>
              </div>

              <div className="hero-metric">
                <span>Duration</span>
                <strong>16 weeks</strong>
              </div>

              <div className="hero-metric">
                <span>Team Size</span>
                <strong>4 members</strong>
              </div>
            </div>

            <div className="hero-analysis">
              <div className="hero-analysis-heading">
                <span>Project Confidence</span>
                <strong>87%</strong>
              </div>

              <div
                className="hero-progress"
                role="progressbar"
                aria-valuenow={87}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="hero-progress-bar"
                  style={{ "--hero-confidence": "87%" }}
                />
              </div>

              <p>
                Based on project characteristics and historical
                estimation data.
              </p>
            </div>
          </div>

          <div className="hero-float-pill hero-float-pill--bottom" aria-hidden="true">
            <strong>ML + Scope</strong> Calibration
          </div>
        </div>
      </div>
    </section>
  );
}

export default HeroSection;
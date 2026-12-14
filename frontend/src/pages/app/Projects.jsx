import { useEffect, useMemo, useState } from "react";
import {
  Clock3,
  Eye,
  Filter,
  FolderKanban,
  Info,
  Search,
  Users,
  X,
} from "lucide-react";

import "./Projects.css";

const THEME_STORAGE_KEY = "planwise-theme";
const ADMIN_THEME_STORAGE_KEY = "planwise-admin-theme";

const INITIAL_PROJECTS = [
  {
    id: 1,
    name: "AI Learning Platform",
    type: "AI / Machine Learning",
    estimate: "PKR 1.20M",
    duration: "6 months",
    complexity: "High",
    status: "Completed",
    teamSize: 5,
    description:
      "Adaptive study roadmaps, automated quiz generation, instructor analytics, and cloud inference.",
  },
  {
    id: 2,
    name: "E-Commerce Marketplace",
    type: "E-Commerce",
    estimate: "PKR 850K",
    duration: "5 months",
    complexity: "Medium",
    status: "In Progress",
    teamSize: 4,
    description:
      "Multi-vendor catalog, real-time inventory tracking, payment gateway integration, and order management.",
  },
  {
    id: 3,
    name: "Healthcare Mobile App",
    type: "Mobile Application",
    estimate: "PKR 1.05M",
    duration: "7 months",
    complexity: "High",
    status: "Planning",
    teamSize: 5,
    description:
      "Patient appointment booking, telehealth reminders, and secure health record access.",
  },
  {
    id: 4,
    name: "Company Management Portal",
    type: "Web Application",
    estimate: "PKR 620K",
    duration: "4 months",
    complexity: "Medium",
    status: "Completed",
    teamSize: 3,
    description:
      "Internal role-based operations hub for HR attendance, task tracking, and department reporting.",
  },
  {
    id: 5,
    name: "Cloud SaaS Platform",
    type: "SaaS",
    estimate: "PKR 1.45M",
    duration: "8 months",
    complexity: "High",
    status: "Planning",
    teamSize: 6,
    description:
      "Multi-tenant subscription billing, workspace permissions, audit logs, and automated backups.",
  },
];

function resolveGlobalTheme() {
  const docTheme = document.documentElement.getAttribute("data-theme");
  if (docTheme === "dark" || docTheme === "light") {
    return docTheme;
  }

  const saved =
    localStorage.getItem(THEME_STORAGE_KEY) ||
    localStorage.getItem(ADMIN_THEME_STORAGE_KEY);

  if (saved === "dark" || saved === "light") {
    return saved;
  }

  if (
    typeof window !== "undefined" &&
    window.matchMedia &&
    window.matchMedia("(prefers-color-scheme: dark)").matches
  ) {
    return "dark";
  }

  return "light";
}

function Projects() {
  const [globalTheme, setGlobalTheme] = useState(() => resolveGlobalTheme());
  const [searchTerm, setSearchTerm] = useState("");
  const [projectType, setProjectType] = useState("all");
  const [selectedProject, setSelectedProject] = useState(null);

  useEffect(() => {
    const syncGlobalTheme = () => {
      setGlobalTheme(resolveGlobalTheme());
    };

    syncGlobalTheme();

    const observer = new MutationObserver(syncGlobalTheme);
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "class"],
    });

    window.addEventListener("storage", syncGlobalTheme);

    const mediaQuery = window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;
    if (mediaQuery) {
      mediaQuery.addEventListener("change", syncGlobalTheme);
    }

    return () => {
      observer.disconnect();
      window.removeEventListener("storage", syncGlobalTheme);
      if (mediaQuery) {
        mediaQuery.removeEventListener("change", syncGlobalTheme);
      }
    };
  }, []);

  useEffect(() => {
    if (!selectedProject) return undefined;

    const handleKeyDown = (event) => {
      if (event.key === "Escape") {
        setSelectedProject(null);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedProject]);

  const filteredProjects = useMemo(() => {
    return INITIAL_PROJECTS.filter((project) => {
      const matchesSearch =
        project.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        project.type.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesType =
        projectType === "all" || project.type === projectType;

      return matchesSearch && matchesType;
    });
  }, [searchTerm, projectType]);

  const activeProjectsCount = useMemo(() => {
    return INITIAL_PROJECTS.filter((item) => item.status !== "Completed")
      .length;
  }, []);

  return (
    <div
      className={`projects-page theme-${globalTheme}`}
      data-theme={globalTheme}
    >
      {/* PAGE HEADER */}
      <section
        className="projects-header projects-anim-enter"
        style={{ "--section-delay": "0ms" }}
      >
        <div>
          <span className="projects-label">PROJECT MANAGEMENT</span>
          <h1>Your Projects</h1>
          <p>
            View, search, and manage your previously analyzed software projects
            and their estimates.
          </p>
        </div>

        <a href="/app/estimate/new" className="projects-new-btn">
          <span>+</span>
          New Estimate
        </a>
      </section>

      {/* PROJECT SUMMARY */}
      <section className="projects-summary">
        <div
          className="project-summary-card projects-anim-card"
          style={{ "--card-delay": "60ms" }}
        >
          <div className="summary-icon">
            <FolderKanban />
          </div>

          <div>
            <span>Total Projects</span>
            <strong>{INITIAL_PROJECTS.length}</strong>
          </div>
        </div>

        <div
          className="project-summary-card projects-anim-card"
          style={{ "--card-delay": "115ms" }}
        >
          <div className="summary-icon">
            <Clock3 />
          </div>

          <div>
            <span>Active Projects</span>
            <strong>{activeProjectsCount}</strong>
          </div>
        </div>

        <div
          className="project-summary-card projects-anim-card"
          style={{ "--card-delay": "170ms" }}
        >
          <div className="summary-icon">
            <Users />
          </div>

          <div>
            <span>Total Estimates</span>
            <strong>{INITIAL_PROJECTS.length}</strong>
          </div>
        </div>
      </section>

      {/* PROJECT LIST */}
      <section
        className="projects-card projects-anim-enter"
        style={{ "--section-delay": "160ms" }}
      >
        <div className="projects-card-header">
          <div>
            <span className="section-step">PROJECT LIBRARY</span>
            <h2>All projects</h2>
            <p>Your saved project estimates and planning analyses.</p>
          </div>
        </div>

        {/* SEARCH + FILTER */}
        <div className="projects-toolbar">
          <div className="projects-search">
            <Search />
            <input
              type="text"
              placeholder="Search projects..."
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
            />
          </div>

          <div className="projects-filter">
            <Filter />
            <select
              value={projectType}
              onChange={(event) => setProjectType(event.target.value)}
            >
              <option value="all">All Project Types</option>
              <option value="Web Application">Web Application</option>
              <option value="Mobile Application">Mobile Application</option>
              <option value="Desktop Software">Desktop Software</option>
              <option value="AI / Machine Learning">AI / Machine Learning</option>
              <option value="SaaS">SaaS</option>
              <option value="E-Commerce">E-Commerce</option>
            </select>
          </div>
        </div>

        {/* TABLE */}
        <div className="projects-table-wrapper">
          <table className="projects-table">
            <thead>
              <tr>
                <th>PROJECT</th>
                <th>TYPE</th>
                <th>ESTIMATE</th>
                <th>DURATION</th>
                <th>COMPLEXITY</th>
                <th>STATUS</th>
                <th>ACTION</th>
              </tr>
            </thead>

            <tbody>
              {filteredProjects.length > 0 ? (
                filteredProjects.map((project, idx) => (
                  <tr
                    key={project.id}
                    className="project-row-anim"
                    style={{ "--row-delay": `${200 + idx * 50}ms` }}
                  >
                    <td>
                      <div className="project-name-cell">
                        <div className="project-table-icon">
                          <FolderKanban />
                        </div>

                        <div>
                          <strong>{project.name}</strong>
                          <span>
                            Project #{String(project.id).padStart(3, "0")}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td>
                      <span className="project-type">{project.type}</span>
                    </td>

                    <td>
                      <strong className="estimate-value">
                        {project.estimate}
                      </strong>
                    </td>

                    <td>{project.duration}</td>

                    <td>
                      <span
                        className={`complexity-badge complexity-${project.complexity.toLowerCase()}`}
                      >
                        {project.complexity}
                      </span>
                    </td>

                    <td>
                      <span
                        className={`status-badge status-${project.status
                          .toLowerCase()
                          .replace(" ", "-")}`}
                      >
                        {project.status}
                      </span>
                    </td>

                    <td>
                      <button
                        type="button"
                        className="view-project-btn"
                        onClick={() => setSelectedProject(project)}
                      >
                        <Eye />
                        <span>View</span>
                      </button>
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan="7" className="projects-empty-state">
                    No projects found matching your search or filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* FOOT NOTE */}
      <section
        className="projects-note projects-anim-card"
        style={{ "--card-delay": "240ms" }}
      >
        <div className="projects-note-mark">
          <Info size={14} />
        </div>

        <div>
          <strong>Intelligent project history</strong>
          <p>
            Saved projects will later contain their complete estimation results,
            risks, recommendations, resource planning, milestones, and
            financial analysis.
          </p>
        </div>
      </section>

      {/* PROJECT DETAILS MODAL BOX ON SAME SCREEN */}
      {selectedProject && (
        <div
          className="project-detail-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="project-detail-title"
          onClick={() => setSelectedProject(null)}
        >
          <div
            className="project-detail-modal"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="project-detail-header">
              <div>
                <span className="section-step">
                  PROJECT #{String(selectedProject.id).padStart(3, "0")}
                </span>
                <h2 id="project-detail-title">{selectedProject.name}</h2>
              </div>

              <button
                type="button"
                className="project-detail-close-icon"
                onClick={() => setSelectedProject(null)}
                aria-label="Close modal"
              >
                <X size={16} />
              </button>
            </div>

            <p className="project-detail-desc">{selectedProject.description}</p>

            <div className="project-detail-grid">
              <div className="project-detail-item">
                <span>Project Type</span>
                <strong>{selectedProject.type}</strong>
              </div>

              <div className="project-detail-item">
                <span>Estimated Cost</span>
                <strong>{selectedProject.estimate}</strong>
              </div>

              <div className="project-detail-item">
                <span>Duration</span>
                <strong>{selectedProject.duration}</strong>
              </div>

              <div className="project-detail-item">
                <span>Complexity</span>
                <strong>{selectedProject.complexity}</strong>
              </div>

              <div className="project-detail-item">
                <span>Status</span>
                <strong>{selectedProject.status}</strong>
              </div>

              <div className="project-detail-item">
                <span>Team Size</span>
                <strong>{selectedProject.teamSize} Members</strong>
              </div>
            </div>

            <div className="project-detail-footer">
              <button
                type="button"
                className="project-detail-close-btn"
                onClick={() => setSelectedProject(null)}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default Projects;
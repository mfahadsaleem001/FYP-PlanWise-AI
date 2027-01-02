import { hours } from "../../services/workspace";
import { Page, Empty, Costs } from "./WorkspaceUI";
import { Quote, ScheduleInfo, Team, Review, Staffing } from "./EstimateView";
import { useWorkspace, date, money } from "../../services/workspace";
import "./ProjectDetails.css";

function EstimateSection({ project }) {
  const { result, inputs, description } = project;

  return (
    <section className="lw-panel">
      <h2>Project estimate</h2>

      {result ? (
        <>
          <Quote project={project} />
          <ScheduleInfo result={result} />
        </>
      ) : (
        <p>No saved estimate for this project.</p>
      )}

      <h3>Requirements</h3>
      <p className="pd-description">{description}</p>

      {result && (
        <ul className="pd-tags">
          <li>{inputs.features} features</li>
          <li>{inputs.team} planned team members</li>
          <li>{result.scope} scope</li>
        </ul>
      )}
    </section>
  );
}

function ReviewSection({ project }) {
  return (
    <section className="lw-panel">
      <Review project={project} />
      <footer className="pd-actions">
        <a href={`/app/risks?project=${project.id}`}>Review risks</a>
        <a
          className="primary"
          href={`/app/recommendations?project=${project.id}`}
        >
          Recommendations
        </a>
      </footer>
    </section>
  );
}

function CompletedDelivery({ delivery }) {
  return (
    <section className="lw-panel">
      <h2>Completed delivery</h2>
      <p>
        {hours(delivery.hours)} actual hours · {delivery.working_days} working days
      </p>
      <strong className="pd-amount">{money(delivery.cost_pkr)} final cost</strong>
      <p>Recorded by admin · {date(delivery.recorded_at)}</p>
    </section>
  );
}

export default function ProjectDetails() {
  const { projects, requests } = useWorkspace();
  const projectId = Number(location.pathname.split("/")[3]);
  const project = projects.find((item) => item.id === projectId);

  if (!project) {
    return (
      <Empty>
        Project unavailable. <a href="/app/projects">Back to projects</a>
      </Empty>
    );
  }

  const { result } = project;
  const request = requests.find((item) => item.id === project.request_id);

  return (
    <Page
      title={project.name}
      label="Project details"
      description={`${project.type} · ${project.status} · ${date(project.created)}`}
      action={
        <a className="pd-back" href="/app/projects">
          Back to projects
        </a>
      }
    >
      <div className="pd-page">
        <div className="pd-column">
          <EstimateSection project={project} />
          {result && <ReviewSection project={project} />}
        </div>

        <aside className="pd-column">
          {result?.delivery && (
            <CompletedDelivery delivery={result.delivery} />
          )}

          {result && (
            <section className="lw-panel">
              <Staffing result={result} />
            </section>
          )}

          <Team project={project} />

          {result && (
            <section className="lw-panel">
              <h2>Cost breakdown</h2>
              <Costs result={result} />
              <p>Pricing category · {result.cost_category}</p>
              <a href={`/app/reports?project=${project.id}`}>Preview report →</a>
            </section>
          )}

          {request && (
            <section className="lw-panel">
              <h2>Development · {request.status}</h2>
              <a href={`/app/messages?request=${request.id}`}>
                Admin conversation →
              </a>
            </section>
          )}
        </aside>
      </div>
    </Page>
  );
}
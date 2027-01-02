import { hours } from "../../services/workspace";
import { money } from "../../services/workspace";

import {
  Clock,
  Users,
  CalendarDays,
  AlertTriangle,
} from "lucide-react";

/* =====================================================
   QUOTE
===================================================== */

export function Quote({ project }) {
  const r = project.result;

  return (
    <div className="ev-quote">
      <div>
        <strong>
          Tentative quote
        </strong>

        <small>
          {r.assigned_team === 0
            ? "No team assigned. Dates use planned team size."
            : r.available_team +
              " available of " +
              r.assigned_team +
              " assigned."}
        </small>
      </div>

      <div className="pw-amount">
        <small>Estimated cost</small>
        <b>{money(r.cost.total_cost_pkr)}</b>
      </div>

      <small>
        Limited verified delivery data. Confirm pricing before committing.{" "}
        {r.cost_category} pricing · {hours(r.pricing_hours)} project
        hours · {money(r.cost.cost_per_hour)}/h effective rate.

        {r.cost.model_weight > 0
          ? " Model and rate blend."
          : (
              <>
                {" "}Rate-based only.{" "}
                {r.cost.training_range_hours
                  ? "Outside pricing data range (" +
                    r.cost.training_range_hours.map(hours).join("–") +
                    " h)."
                  : "No verified model coverage in use."}
              </>
            )}

        {r.original_quote_pkr != null && (
          <>
            {" "}Previous quote {money(r.original_quote_pkr)}.
            Recalculated for planning only.
          </>
        )}
      </small>
    </div>
  );
}

/* =====================================================
   STAFFING
===================================================== */

export function Staffing({ result: r }) {
  if (!r.team_plan?.length) return null;

  return (
    <section className="pw-staff">
      <div className="pw-staff-top">
        <h3>
          <Users size={17} />
          Recommended team
        </h3>

        <strong>{r.recommended_team} people</strong>
      </div>

      <div className="pw-staff-roles">
        {r.team_plan.map(({ role, count }, index) => (
          <div
            key={role}
            style={{ animationDelay: index * 45 + "ms" }}
          >
            <b>{count}</b>

            <span>
              {role}
              {count > 1 ? "s" : ""}
            </span>
          </div>
        ))}
      </div>

      {r.minimum_team != null && (
        <p>
          Capacity minimum · {r.minimum_team} full-time{" "}
          {r.minimum_team === 1 ? "person" : "people"} at{" "}
          {r.utilization_pct}% productive time. Specialist
          roles can be part-time or combined.
        </p>
      )}

      <small>
        Suggested from scope and workload. Pricing uses the
        planned team of {r.planned_team}.
      </small>
    </section>
  );
}

/* =====================================================
   SCHEDULE INFORMATION
===================================================== */

export function ScheduleInfo({ result: r }) {
  const items = [
    [Clock, "Project effort", hours(r.estimated_hours) + " h"],
    [Users, "Person-days", Number(r.person_days).toFixed(1)],
    [
      CalendarDays,
      "Estimated working days",
      r.estimated_days ?? "No capacity",
    ],
    ...(r.available_days == null ? [] : [[CalendarDays, "Available working days", r.available_days]]),
  ];

  return (
    <section className="ev-schedule">
      <div className="ev-metrics">
        {items.map(([Icon, k, v]) => (
          <div key={k}>
            <Icon size={16} />
            <small>{k}</small>
            <strong>{v}</strong>
          </div>
        ))}
      </div>

      {r.effort?.task_estimates?.length ? (
        <details>
          <summary>
            Estimated breakdown · {r.task_count} tasks
          </summary>

          {r.effort.task_estimates.map((task, index) => (
            <p
              key={index}
              style={{ overflowWrap: "anywhere" }}
            >
              {index + 1}. {task.task} ·{" "}
              <strong>{hours(task.hours)} h</strong>
            </p>
          ))}
        </details>
      ) : (
        <p>
          Raw model output · {hours(r.raw_hours)} h per task ×{" "}
          {r.task_count} tasks. One person-day is 8 hours.
        </p>
      )}

      <p>
        {r.utilization_pct}% productive time ·{" "}
        {r.reserve_pct}% schedule reserve ·{" "}
        {hours(r.planning_hours)} h including reserve.{" "}

        {r.utilization_pct === 100 && r.reserve_pct === 0
          ? "Best case with full parallelism. "
          : ""}

        Task model accuracy is limited. Validate against a
        task breakdown.
      </p>

      <p>
        {r.assigned_team ? "Assigned" : "Planned"} capacity ·{" "}
        {hours(r.capacity_hours_per_day)} h per working day

        {r.assigned_team > 0 &&
          " (weekly availability ÷ 5 × productive share)"}
      </p>

      <strong className={r.schedule_pressure ? "ev-pressure" : ""}>
        {r.estimated_days === null
          ? "Schedule blocked"
          : r.available_days == null
            ? "No deadline specified"
            : r.estimated_days > r.available_days
              ? "Over deadline by " +
                (r.estimated_days - r.available_days) +
                " working days"
              : r.schedule_pressure
                ? "Tight schedule · 90% or more capacity used"
                : "Within available time"}
      </strong>
    </section>
  );
}

/* =====================================================
   PROJECT REVIEW
===================================================== */

export function Review({ project }) {
  const r = project.result;

  return (
    <section className="ev-review">
      <h3>
        <AlertTriangle size={17} />
        Risk review · {r.risk.risk_level} ({r.risk.risk_score}/100)
      </h3>

      <small>
        Planning index based on requirements, schedule and
        staffing. This score is not a probability.
      </small>

      {r.review_risks.map((reason) => (
        <p key={reason}>{reason}</p>
      ))}

      <h3>Recommendations</h3>

      <ol>
        {r.recommendations.map((t, i) => (
          <li key={t}>
            {t} {project.completed.includes(i) && "✓"}
          </li>
        ))}
      </ol>
    </section>
  );
}

/* =====================================================
   ASSIGNED TEAM
===================================================== */

export function Team({ project }) {
  const r = project.result;

  return (
    <section className="lw-panel">
      <h2>Assigned team</h2>

      {project.team.length ? (
        project.team.map((m, i) => (
          <p key={i}>
            {m.name} · {m.role} · {hours(m.weekly_hours)} h/week
            available
          </p>
        ))
      ) : (
        <p>
          Request a team to confirm the delivery schedule.
        </p>
      )}

      {r && !r.delivery && (
        <>
          <p>
            Required coverage · {r.required_roles.join(", ")}
          </p>

          {r.missing_roles.length > 0 && (
            <p>
              Missing · {r.missing_roles.join(", ")}
            </p>
          )}

          <a
            className="primary"
            href={
              "/app/recommendations?project=" +
              project.id +
              "&assign=1"
            }
          >
            {project.team.length
              ? "Review staffing"
              : "Assign Team"}
          </a>

          <small>
            Send a staffing request to the admin. Only the
            admin can assign employees.
          </small>
        </>
      )}
    </section>
  );
}

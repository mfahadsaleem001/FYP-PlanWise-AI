import { ArrowUpRight } from "lucide-react";
import "./PlannerHeader.css";

export default function PlannerHeader({ label, title, children }) {
  const today = new Date();
  const format = options => today.toLocaleDateString("en-US", options);

  return (
    <header className="planner-header">
      <div className="planner-date" aria-label={format({ dateStyle: "full" })}>
        <span>{format({ weekday: "long" })}</span>
        <strong>{today.getDate()}</strong>
        <span>{format({ month: "long" })}</span>
      </div>
      <div className="planner-copy">
        <span>{label}</span>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      <a href="/employee/calendar">
        Open calendar <ArrowUpRight size={17} aria-hidden="true" />
      </a>
    </header>
  );
}

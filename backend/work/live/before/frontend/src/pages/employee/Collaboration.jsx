import { useEffect, useState } from "react";
import "./EmployeeDashboard.css";
import "./PlannerHeader.css";
import "./Collaboration.css";

export function CollaborationHeader({ icon: Icon, count, unit, title, children, action }) {
  return (
    <header className="planner-header">
      <div className="planner-date">
        <Icon size={22} />
        <strong>{count}</strong>
        <span>{unit}</span>
      </div>
      <div className="planner-copy">
        <span>Project collaboration</span>
        <h1>{title}</h1>
        <p>{children}</p>
      </div>
      {action}
    </header>
  );
}

export function CollaborationStats({ items }) {
  const [progress, setProgress] = useState(0);
  useEffect(() => {
    const start = performance.now();
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame;
    function tick(now) {
      const t = reduced ? 1 : Math.min(1, Math.max(0, now - start) / 720);
      setProgress(1 - (1 - t) ** 3);
      if (t < 1) frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  return (
    <section className="ed-stats" aria-label="Overview">
      {items.map(([label, value, Icon, tone], i) => (
        <div className="ed-card ed-stat" key={label}
          style={{ "--tone": `var(--ed-${tone})`, "--delay": i * 55 + "ms" }}>
          <Icon size={21} />
          <div><span>{label}</span><strong>{Math.round(value * progress)}</strong></div>
        </div>
      ))}
    </section>
  );
}

export function ProjectSearch({ value, onChange, label }) {
  return (
    <input className="ecoll-search" type="search" aria-label={label} placeholder={label}
      value={value} onChange={event => onChange(event.target.value)} />
  );
}

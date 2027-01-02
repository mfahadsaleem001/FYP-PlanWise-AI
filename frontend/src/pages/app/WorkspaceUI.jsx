import { displayBreakdown } from "../../services/workspace";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { money } from "../../services/workspace";

export function Page({ title, label, description, action, children }) {
  return (
    <div className="lw">
      <header className="uw-hero">
        <div>
          <span>{label}</span>
          <h1>{title}</h1>
          <p>{description}</p>
        </div>
        {action}
      </header>
      {children}
    </div>
  );
}

export function Stats({ items }) {
  return (
    <section className="lw-stats">
      {items.map(([label, value, Icon], i) => (
        <div
          className="uw-stat"
          key={label}
          style={{ "--card-delay": `${i * 60}ms` }}
        >
          <div>
            <Icon size={20} />
          </div>
          <div>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        </div>
      ))}
    </section>
  );
}

export function Modal({ title, close, children, variant = "" }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    if (!el.open) {
      el.showModal();
    }

    return () => {
      if (el.open) {
        el.close();
      }
    };
  }, []);

  return (
    <dialog
      className={`lw-modal ${variant}`.trim()}
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <header>
        <h2>{title}</h2>
        <button aria-label="Close" type="button" onClick={close}>
          <X size={18} />
        </button>
      </header>
      {children}
    </dialog>
  );
}

export function Empty({ children }) {
  return (
    <div className="lw-panel lw-empty">
      {children || (
        <>
          No estimates yet.{" "}
          <a href="/app/estimate/new">Create your first estimate</a>
        </>
      )}
    </div>
  );
}

export function Costs({ result }) {
  const breakdown = displayBreakdown(result?.cost);

  return (
    <div className="lw-list">
      <small>Allocation reflects task effort and work type. These amounts are provisional.</small>
      {Object.entries(breakdown).map(([key, amount]) => (
        <div key={key}>
          <span>
            {key === "ui_ux" ? "UI / UX" : key.replaceAll("_", " / ")}
          </span>
          <strong>{money(amount)}</strong>
        </div>
      ))}
    </div>
  );
}
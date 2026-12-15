import { useEffect } from "react";
import type { ViewPoint } from "../lib/view";

type Props = {
  points: ViewPoint[];
  selectedId: string | null;
  onSelect: (id: string) => void;
};

export function Timeline({ points, selectedId, onSelect }: Props) {
  useEffect(() => {
    if (!selectedId) return;
    const node = document.getElementById(`step-${selectedId}`);
    if (!node) return;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    node.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [selectedId]);

  return (
    <section className="drive-section" aria-label="Weather along the drive">
      <h2 className="section-title">Along the drive</h2>
      <ol className="timeline">
        {points.map((point) => (
          <li key={point.id} id={`step-${point.id}`} className={point.id === selectedId ? "step is-selected" : "step"} data-kind={point.kind}>
            <button type="button" className="step-hit" onClick={() => onSelect(point.id)} aria-pressed={point.id === selectedId}>
              <span className="step-top">
                <span className="step-time">
                  {point.timeLabel}
                  <small>{point.dayLabel}</small>
                </span>
                <span className="step-temp">{point.tempLabel ?? "—"}</span>
              </span>
              <span className="step-place">{point.title}</span>
              <span className="step-meta">
                <span className="pill">
                  <i aria-hidden="true" />
                  {point.conditionLabel}
                </span>
                <span>{point.progressLabel}</span>
              </span>
              {(point.precipLabel || point.windLabel || point.visLabel || point.feelsLabel) && (
                <span className="step-facts">
                  {point.precipLabel && <span>{point.precipLabel}</span>}
                  {point.amountLabel && <span>{point.amountLabel}</span>}
                  {point.windLabel && <span>Wind {point.windLabel}</span>}
                  {point.visLabel && <span>Visibility {point.visLabel}</span>}
                  {point.feelsLabel && <span>{point.feelsLabel}</span>}
                </span>
              )}
              {point.hazards.length > 0 && (
                <ul className="hazards">
                  {point.hazards.map((hazard) => (
                    <li key={hazard.label}>{hazard.label}</li>
                  ))}
                </ul>
              )}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}

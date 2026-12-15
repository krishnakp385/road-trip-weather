import { formatClock, formatDay } from "../lib/time";
import type { NwsAlert } from "../types";

type Props = {
  alerts: NwsAlert[];
  error: string | null;
  checked: boolean;
  timeZone: string;
};

export function Alerts({ alerts, error, checked, timeZone }: Props) {
  if (!checked) return null;
  return (
    <section className="drive-section" aria-label="Weather alerts">
      <h2 className="section-title">Weather alerts</h2>
      {error && <p className="quiet-note">{error} Forecast hazards below still apply.</p>}
      {!error && alerts.length === 0 && <p className="quiet-note">No active National Weather Service alerts along this drive.</p>}
      <div className="alert-list">
        {alerts.slice(0, 6).map((alert) => (
          <article key={alert.id} className={`alert sev-${alert.severity.toLowerCase()}`}>
            <p className="alert-kicker">{alert.severity}</p>
            <h3>{alert.event}</h3>
            {alert.area && <p className="alert-area">{trimArea(alert.area)}</p>}
            <p className="alert-when">{alertWindow(alert, timeZone)}</p>
            <p>{alert.headline}</p>
            {(alert.description || alert.instruction) && (
              <details>
                <summary>Details</summary>
                {alert.description && <p>{alert.description}</p>}
                {alert.instruction && <p className="alert-do">{alert.instruction}</p>}
              </details>
            )}
          </article>
        ))}
      </div>
      {alerts.length > 6 && <p className="quiet-note">{alerts.length - 6} more alerts overlap this drive.</p>}
    </section>
  );
}

function trimArea(area: string): string {
  if (area.length <= 160) return area;
  return `${area.slice(0, 157).trim()}…`;
}

function alertWindow(alert: NwsAlert, timeZone: string): string {
  const ends = alert.ends ? Date.parse(alert.ends) : NaN;
  const onset = alert.onset ? Date.parse(alert.onset) : NaN;
  const parts: string[] = [];
  if (!Number.isNaN(onset)) parts.push(`From ${formatDay(new Date(onset), timeZone)} ${formatClock(new Date(onset), timeZone)}`);
  if (!Number.isNaN(ends)) parts.push(`until ${formatDay(new Date(ends), timeZone)} ${formatClock(new Date(ends), timeZone)}`);
  return parts.join(" ");
}

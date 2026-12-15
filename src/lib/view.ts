import { alertOverlaps, sortAlerts } from "./alerts";
import { sliceLine } from "./sample";
import { formatAround, formatClock, formatDay, zoneAbbrev } from "./time";
import {
  formatDistance,
  formatDuration,
  formatHazard,
  formatPrecipAmount,
  formatSpeed,
  formatTemp,
  formatVisibility,
  tempNumber,
  tempSuffix,
} from "./units";
import {
  classifyHour,
  hourCovering,
  precipPhrase,
  scoreConditions,
  summaryVerb,
  verbNoun,
  verbRank,
  weatherLabel,
  worseKind,
} from "./weather";
import type { ConditionKind, Hazard, NwsAlert, PlannedTrip, Units } from "../types";

export type ViewPoint = {
  id: string;
  lat: number;
  lon: number;
  title: string;
  shortName: string;
  timeZone: string;
  timeLabel: string;
  etaMs: number;
  around: string;
  dayLabel: string;
  tempLabel: string | null;
  feelsLabel: string | null;
  conditionLabel: string;
  kind: ConditionKind;
  precipLabel: string | null;
  amountLabel: string | null;
  windLabel: string | null;
  visLabel: string | null;
  progressLabel: string;
  hazards: Array<{ kind: Hazard["kind"]; label: string }>;
  missing: boolean;
  tempC: number | null;
  rawHazards: Hazard[];
};

export type DriveSegment = { kind: ConditionKind; coords: [number, number][] };

export type Summary = { text: string; emphasis: string; tone: "calm" | "mixed" | "alert" };

export type Suggestion = {
  better: boolean;
  departureMs: number;
  text: string;
  detail: string;
};

export type DriveView = {
  points: ViewPoint[];
  segments: DriveSegment[];
  summary: Summary;
  stats: string;
  alerts: NwsAlert[];
};

export function buildDriveView(trip: PlannedTrip, departureMs: number, units: Units): DriveView {
  const points = trip.points.map((point, index) => decorate(point, departureMs, units, index, trip.points.length, trip.distanceM));
  const segments: DriveSegment[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const coords = sliceLine(trip.vertices, trip.points[i].distanceM, trip.points[i + 1].distanceM);
    if (coords.length >= 2) segments.push({ kind: worseKind(points[i].kind, points[i + 1].kind), coords });
  }
  const dest = points[points.length - 1];
  const arrivalMs = dest ? dest.etaMs : departureMs + trip.durationS * 1000;
  const stats = `${formatDistance(trip.distanceM, units)} · ${formatDuration(trip.durationS)}${dest ? ` · arrive ${dest.timeLabel}` : ""}`;
  const endMs = arrivalMs + 15 * 60_000;
  const alerts = sortAlerts(trip.alerts.filter((alert) => alertOverlaps(alert, departureMs, endMs)));
  return { points, segments, summary: withAlerts(summarize(points, units), alerts), stats, alerts };
}

function withAlerts(summary: Summary, alerts: { event: string }[]): Summary {
  if (alerts.length === 0 || summary.tone !== "calm") return summary;
  const event = alerts[0].event.toLowerCase();
  const text = summary.text.replace(/\.$/, "") + `, with a ${event} along the route.`;
  return { text, emphasis: summary.emphasis, tone: "mixed" };
}

function decorate(
  point: PlannedTrip["points"][number],
  departureMs: number,
  units: Units,
  index: number,
  count: number,
  totalM: number,
): ViewPoint {
  const eta = new Date(departureMs + point.travelSeconds * 1000);
  const hour = hourCovering(point.hours, eta.getTime());
  const classified = hour ? classifyHour(hour) : null;
  const kind = classified?.kind ?? "unknown";
  const rawHazards = classified?.hazards ?? [];
  const title = point.region ? `${point.name}, ${point.region}` : point.name;
  let progress = formatDistance(point.distanceM, units);
  if (index === 0) progress = "Depart";
  else if (index === count - 1) progress = `Arrive · ${formatDistance(totalM, units)}`;
  const feels =
    hour?.apparentC != null && Math.abs(hour.apparentC - hour.tempC) >= 3
      ? `feels ${formatTemp(hour.apparentC, units)}`
      : null;
  const hail = rawHazards.some((h) => h.kind === "severe" && h.hail);
  const wind =
    hour && (hour.windKmh >= 16 || rawHazards.some((h) => h.kind === "wind"))
      ? hour.gustKmh > hour.windKmh + 5
        ? `${formatSpeed(hour.windKmh, units)}, gusts ${formatSpeed(hour.gustKmh, units)}`
        : formatSpeed(hour.windKmh, units)
      : null;
  const vis =
    hour?.visibilityM != null && (hour.visibilityM < 16090 || rawHazards.some((h) => h.kind === "visibility"))
      ? formatVisibility(hour.visibilityM, units)
      : null;
  return {
    id: point.id,
    lat: point.lat,
    lon: point.lon,
    title,
    shortName: point.name,
    timeZone: point.timeZone,
    timeLabel: formatClock(eta, point.timeZone),
    etaMs: eta.getTime(),
    around: formatAround(eta, point.timeZone),
    dayLabel: formatDay(eta, point.timeZone),
    tempLabel: hour ? formatTemp(hour.tempC, units) : null,
    feelsLabel: feels,
    conditionLabel: hour ? weatherLabel(hour.code, kind) : "Forecast unavailable",
    kind,
    precipLabel: hour && classified ? precipPhrase(hour, classified.kind, hail) : null,
    amountLabel: hour && hour.precipMm >= 0.2 ? formatPrecipAmount(hour.precipMm, units) : null,
    windLabel: wind,
    visLabel: vis,
    progressLabel: progress,
    hazards: rawHazards.map((hazard) => ({ kind: hazard.kind, label: formatHazard(hazard, units) })),
    missing: !hour,
    tempC: hour ? hour.tempC : null,
    rawHazards,
  };
}

export function summarize(points: ViewPoint[], units: Units): Summary {
  const known = points.filter((point) => !point.missing);
  if (known.length === 0) {
    const text = "Hourly forecast isn't available for that departure.";
    return { text, emphasis: text, tone: "mixed" };
  }
  const tagged = known
    .map((point) => ({ point, verb: summaryVerb(point.kind, point.rawHazards) }))
    .filter((item): item is { point: ViewPoint; verb: string } => Boolean(item.verb));
  if (tagged.length === 0) {
    const temps = known.map((point) => point.tempC).filter((temp): temp is number => temp != null);
    const suffix = tempSuffix(units);
    const range =
      temps.length === 0
        ? ""
        : temps.reduce((min, t) => Math.min(min, tempNumber(t, units)), Infinity) ===
            temps.reduce((max, t) => Math.max(max, tempNumber(t, units)), -Infinity)
          ? `${tempNumber(temps[0], units)}${suffix}`
          : `${Math.min(...temps.map((t) => tempNumber(t, units)))}–${Math.max(...temps.map((t) => tempNumber(t, units)))}${suffix}`;
    const dest = known[known.length - 1];
    const text = range
      ? `Dry the whole way, ${range}, arriving in ${dest.shortName} around ${dest.around}.`
      : `Dry the whole way, arriving in ${dest.shortName} around ${dest.around}.`;
    return { text, emphasis: text, tone: "calm" };
  }
  const verbs = [...new Set(tagged.map((item) => item.verb))].sort((a, b) => verbRank(b) - verbRank(a));
  const top = verbs[0];
  const topPoints = tagged.filter((item) => item.verb === top).map((item) => item.point);
  const lead = `${top} ${placePhrase(topPoints.map((p) => p.shortName))}${timePhrase(topPoints.map((p) => p.around))}`;
  const second = verbs[1];
  let rest = "";
  if (second) {
    const more = tagged.filter((item) => item.verb === second).map((item) => item.point);
    rest = `; ${second.toLowerCase()} ${placePhrase(more.map((p) => p.shortName))}`;
  } else if (tagged.length / known.length <= 0.55) {
    rest = "; otherwise dry";
  } else if (tagged.length / known.length > 0.7) {
    const text = `${top} along most of the drive.`;
    return { text, emphasis: text.replace(/\.$/, ""), tone: toneFor(top) };
  }
  const text = `${lead}${rest}.`;
  return { text, emphasis: lead, tone: toneFor(top) };
}

function placePhrase(names: string[]): string {
  const uniq: string[] = [];
  for (const name of names) if (uniq[uniq.length - 1] !== name) uniq.push(name);
  if (uniq.length <= 1) return `near ${uniq[0] ?? "the route"}`;
  return `from ${uniq[0]} to ${uniq[uniq.length - 1]}`;
}

function timePhrase(labels: string[]): string {
  const uniq: string[] = [];
  for (const label of labels) if (uniq[uniq.length - 1] !== label) uniq.push(label);
  if (uniq.length === 0) return "";
  if (uniq.length === 1) return ` around ${uniq[0]}`;
  return `, ${uniq[0]}–${uniq[uniq.length - 1]}`;
}

function toneFor(verb: string): "calm" | "mixed" | "alert" {
  if (verbRank(verb) >= 3) return "alert";
  if (verbRank(verb) >= 1) return "mixed";
  return "calm";
}

type Scored = { ms: number; score: number; items: Array<{ name: string; verb: string | null }> };

export function suggestDeparture(trip: PlannedTrip, baseMs: number, now = Date.now()): Suggestion | null {
  const zone = trip.origin.timeZone;
  const scored: Scored[] = [];
  for (let hour = -6; hour <= 8; hour++) {
    const ms = baseMs + hour * 3_600_000;
    if (ms < now - 2 * 60_000) continue;
    scored.push(evaluate(trip, ms));
  }
  if (scored.length === 0) return null;
  const base = scored.reduce((best, item) => (Math.abs(item.ms - baseMs) < Math.abs(best.ms - baseMs) ? item : best));
  const minScore = Math.min(...scored.map((item) => item.score));
  const best = scored
    .filter((item) => item.score === minScore)
    .sort((a, b) => Math.abs(a.ms - baseMs) - Math.abs(b.ms - baseMs) || a.ms - b.ms)[0];
  const start = formatClock(new Date(scored[0].ms), zone);
  const end = formatClock(new Date(scored[scored.length - 1].ms), zone);
  const detail = `Compared hourly from ${start} to ${end}.`;
  const baseLabel = formatClock(new Date(base.ms), zone);
  const bestLabel = formatClock(new Date(best.ms), zone);
  const improvement = base.score - best.score;
  if (best.ms === base.ms || improvement < 12) {
    const flat = scored.every((item) => Math.abs(item.score - base.score) < 12);
    const text =
      base.score === 0
        ? `${baseLabel} is a good time to leave within this window.`
        : flat
          ? "Hazards stay on this drive across nearby departure times."
          : `${baseLabel} is about as good as nearby departure times.`;
    return { better: false, departureMs: base.ms, text, detail };
  }
  const baseVerb = topVerb(base);
  const bestVerb = topVerb(best);
  const place = base.items.find((item) => item.verb === baseVerb)?.name;
  let text = `Leaving at ${bestLabel} has fewer hazards than ${baseLabel}.`;
  if (best.score === 0 && baseVerb && place) {
    text = `Leaving at ${bestLabel} looks dry and avoids ${verbNoun(baseVerb)} near ${place}.`;
  } else if (best.score === 0) {
    text = `Leaving at ${bestLabel} looks dry along this route.`;
  } else if (baseVerb && baseVerb !== bestVerb && place) {
    text = `Leaving at ${bestLabel} avoids ${verbNoun(baseVerb)} near ${place}.`;
  }
  return { better: true, departureMs: best.ms, text, detail };
}

function evaluate(trip: PlannedTrip, ms: number): Scored {
  let score = 0;
  const items: Scored["items"] = [];
  for (const point of trip.points) {
    const hour = hourCovering(point.hours, ms + point.travelSeconds * 1000);
    if (!hour) {
      items.push({ name: point.name, verb: null });
      continue;
    }
    const classified = classifyHour(hour);
    score += scoreConditions(classified.kind, classified.hazards);
    items.push({ name: point.name, verb: summaryVerb(classified.kind, classified.hazards) });
  }
  return { ms, score, items };
}

function topVerb(scored: Scored): string | null {
  const verbs = scored.items.map((item) => item.verb).filter((verb): verb is string => Boolean(verb));
  if (verbs.length === 0) return null;
  return [...new Set(verbs)].sort((a, b) => verbRank(b) - verbRank(a))[0];
}

export function zoneLabel(timeZone: string, ms: number): string {
  return zoneAbbrev(new Date(ms), timeZone);
}

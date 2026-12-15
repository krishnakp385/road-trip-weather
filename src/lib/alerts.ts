import { fetchText, mapPool } from "./http";
import type { NwsAlert } from "../types";

type AlertFeature = {
  id?: string;
  properties?: {
    id?: string;
    event?: string;
    headline?: string;
    severity?: string;
    areaDesc?: string;
    description?: string;
    instruction?: string;
    onset?: string;
    effective?: string;
    ends?: string;
    expires?: string;
  };
};

const SEVERITY_RANK: Record<string, number> = {
  Extreme: 0,
  Severe: 1,
  Moderate: 2,
  Minor: 3,
  Unknown: 4,
};

export function parseAlerts(body: unknown): NwsAlert[] {
  const features = (body as { features?: AlertFeature[] })?.features ?? [];
  const alerts: NwsAlert[] = [];
  for (const feature of features) {
    const props = feature.properties;
    if (!props) continue;
    const event = props.event || "Weather alert";
    if (/test/i.test(event)) continue;
    alerts.push({
      id: props.id || feature.id || event,
      event,
      headline: props.headline || event,
      severity: props.severity || "Unknown",
      area: props.areaDesc || "",
      description: (props.description || "").trim(),
      instruction: (props.instruction || "").trim(),
      onset: props.onset || props.effective || null,
      ends: props.ends || props.expires || null,
    });
  }
  return alerts;
}

export function sortAlerts(alerts: NwsAlert[]): NwsAlert[] {
  return [...alerts].sort((a, b) => (SEVERITY_RANK[a.severity] ?? 5) - (SEVERITY_RANK[b.severity] ?? 5));
}

export function alertOverlaps(alert: NwsAlert, startMs: number, endMs: number): boolean {
  const onset = alert.onset ? Date.parse(alert.onset) : NaN;
  const ends = alert.ends ? Date.parse(alert.ends) : NaN;
  const from = Number.isNaN(onset) ? -Infinity : onset;
  const to = Number.isNaN(ends) ? Infinity : ends;
  return from <= endMs && to >= startMs;
}

export async function fetchAlerts(
  points: Array<{ lat: number; lon: number }>,
  signal: AbortSignal,
): Promise<NwsAlert[]> {
  const uniq: Array<{ lat: number; lon: number }> = [];
  for (const point of points) {
    const lat = Math.round(point.lat * 2) / 2;
    const lon = Math.round(point.lon * 2) / 2;
    if (uniq.some((item) => item.lat === lat && item.lon === lon)) continue;
    uniq.push({ lat: point.lat, lon: point.lon });
    if (uniq.length >= 8) break;
  }
  const lists = await mapPool(
    uniq,
    3,
    80,
    async (point) => {
      const url = `https://api.weather.gov/alerts/active?point=${point.lat.toFixed(3)},${point.lon.toFixed(3)}`;
      try {
        const text = await fetchText(url, signal, { Accept: "application/geo+json" }, 15_000);
        if (!text.trim().startsWith("{")) return [];
        return parseAlerts(JSON.parse(text));
      } catch (error) {
        if (error instanceof Error && error.name === "AbortError") throw error;
        return [];
      }
    },
    signal,
  );
  const byId = new Map<string, NwsAlert>();
  for (const alert of lists.flat()) {
    const key = `${alert.event}|${alert.headline}`;
    const existing = byId.get(key);
    if (!existing) {
      byId.set(key, { ...alert });
      continue;
    }
    if (alert.area && !existing.area.includes(alert.area.slice(0, 40))) {
      existing.area = `${existing.area}; ${alert.area}`;
    }
  }
  return sortAlerts([...byId.values()]);
}

import type { ConditionKind, Hazard, HourReading } from "../types";

const RAIN_CODES = new Set([51, 53, 55, 61, 63, 65, 80, 81, 82]);
const SNOW_CODES = new Set([71, 73, 75, 77, 85, 86]);
const ICE_CODES = new Set([56, 57, 66, 67]);
const FOG_CODES = new Set([45, 48]);
const SEVERE_CODES = new Set([95, 96, 99]);

const GUST_WIND_KMH = 64.4;
const SUSTAINED_WIND_KMH = 45;
const COLD_C = -12.2;
const HEAT_C = 37.8;
const LOW_VIS_M = 1609;

export const KIND_COLOR: Record<ConditionKind, string> = {
  fair: "#1f7a45",
  rain: "#1d6cb5",
  snow: "#3d6f99",
  ice: "#64439a",
  fog: "#6f675c",
  wind: "#b26a09",
  severe: "#b42318",
  unknown: "#8d867c",
};

export const KIND_RANK: Record<ConditionKind, number> = {
  unknown: -1,
  fair: 0,
  rain: 1,
  fog: 2,
  wind: 3,
  snow: 4,
  ice: 5,
  severe: 6,
};

const LABELS: Record<number, string> = {
  0: "Clear",
  1: "Mainly clear",
  2: "Partly cloudy",
  3: "Overcast",
  45: "Fog",
  48: "Freezing fog",
  51: "Light drizzle",
  53: "Drizzle",
  55: "Heavy drizzle",
  56: "Light freezing drizzle",
  57: "Freezing drizzle",
  61: "Light rain",
  63: "Rain",
  65: "Heavy rain",
  66: "Light freezing rain",
  67: "Freezing rain",
  71: "Light snow",
  73: "Snow",
  75: "Heavy snow",
  77: "Snow grains",
  80: "Light rain showers",
  81: "Rain showers",
  82: "Heavy rain showers",
  85: "Snow showers",
  86: "Heavy snow showers",
  95: "Thunderstorm",
  96: "Thunderstorm with hail",
  99: "Thunderstorm with heavy hail",
};

export function weatherLabel(code: number, kind: ConditionKind): string {
  return LABELS[code] ?? (kind === "fair" ? "Fair" : kind[0].toUpperCase() + kind.slice(1));
}

export type Classified = { kind: ConditionKind; hazards: Hazard[] };

export function classifyHour(hour: HourReading): Classified {
  const code = hour.code;
  const hazards: Hazard[] = [];
  let kind: ConditionKind = "fair";

  const rainCode = RAIN_CODES.has(code);
  const snowCode = SNOW_CODES.has(code) || hour.snowCm >= 0.15;
  const iceCode = ICE_CODES.has(code);
  const freezingRain = rainCode && hour.tempC <= 0 && (hour.precipMm > 0 || (hour.precipProb ?? 0) >= 30);
  const heavyRain = code === 65 || code === 82 || hour.precipMm >= 4 || ((hour.precipProb ?? 0) >= 70 && hour.precipMm >= 2.5);
  const heavySnow = code === 75 || code === 86 || hour.snowCm >= 1.5;
  const strongWind = hour.gustKmh >= GUST_WIND_KMH || hour.windKmh >= SUSTAINED_WIND_KMH;
  const lowVis = hour.visibilityM != null && hour.visibilityM < LOW_VIS_M;

  if (SEVERE_CODES.has(code)) kind = "severe";
  else if (iceCode || freezingRain) kind = "ice";
  else if (snowCode) kind = "snow";
  else if (FOG_CODES.has(code) || lowVis) kind = "fog";
  else if (rainCode || hour.precipMm >= 0.4) kind = "rain";
  else if (strongWind) kind = "wind";

  if (kind === "severe") hazards.push({ kind: "severe", hail: code === 96 || code === 99 });
  if (kind === "ice") hazards.push({ kind: "ice", freezingRain: iceCode || freezingRain });
  if (kind === "snow" || snowCode) hazards.push({ kind: "snow", heavy: heavySnow });
  if (kind === "rain" && heavyRain) hazards.push({ kind: "rain" });
  if (strongWind) hazards.push({ kind: "wind", gustKmh: hour.gustKmh, windKmh: hour.windKmh });
  if (lowVis && hour.visibilityM != null) hazards.push({ kind: "visibility", meters: hour.visibilityM });
  if (hour.tempC <= COLD_C) hazards.push({ kind: "cold", tempC: hour.tempC });
  if (hour.tempC >= HEAT_C) hazards.push({ kind: "heat", tempC: hour.tempC });

  return { kind, hazards };
}

export function worseKind(a: ConditionKind, b: ConditionKind): ConditionKind {
  if (a === "unknown") return b;
  if (b === "unknown") return a;
  return KIND_RANK[a] >= KIND_RANK[b] ? a : b;
}

export function scoreConditions(kind: ConditionKind, hazards: Hazard[]): number {
  let score = 0;
  if (kind === "severe") score += 100;
  else if (kind === "ice") score += 80;
  else if (kind === "snow") score += hazards.some((h) => h.kind === "snow" && h.heavy) ? 55 : 36;
  else if (kind === "fog") score += 22;
  else if (kind === "wind") score += 24;
  else if (kind === "rain") score += hazards.some((h) => h.kind === "rain") ? 18 : 6;
  if (kind !== "wind" && hazards.some((h) => h.kind === "wind")) score += 14;
  if (hazards.some((h) => h.kind === "cold" || h.kind === "heat")) score += 12;
  if (kind !== "fog" && hazards.some((h) => h.kind === "visibility")) score += 10;
  return score;
}

const VERB_RANK: Record<string, number> = {
  "Severe weather": 7,
  "Icy roads possible": 6,
  "Snow likely": 5,
  "Extreme cold": 4,
  "Extreme heat": 4,
  "Low visibility": 3,
  "Fog likely": 3,
  "Strong wind": 3,
  "Heavy rain": 2,
  "Rain likely": 1,
};

export function summaryVerb(kind: ConditionKind, hazards: Hazard[]): string | null {
  if (kind === "severe") return "Severe weather";
  if (kind === "ice") return "Icy roads possible";
  if (kind === "snow") return "Snow likely";
  if (hazards.some((h) => h.kind === "cold")) return "Extreme cold";
  if (hazards.some((h) => h.kind === "heat")) return "Extreme heat";
  if (kind === "fog") return hazards.some((h) => h.kind === "visibility") ? "Low visibility" : "Fog likely";
  if (kind === "wind" || hazards.some((h) => h.kind === "wind")) return "Strong wind";
  if (kind === "rain" && hazards.some((h) => h.kind === "rain")) return "Heavy rain";
  if (kind === "rain") return "Rain likely";
  if (hazards.some((h) => h.kind === "visibility")) return "Low visibility";
  return null;
}

export function verbRank(verb: string): number {
  return VERB_RANK[verb] ?? 0;
}

export function verbNoun(verb: string): string {
  switch (verb) {
    case "Snow likely":
      return "snow";
    case "Icy roads possible":
      return "icy roads";
    case "Heavy rain":
      return "heavy rain";
    case "Rain likely":
      return "rain";
    case "Strong wind":
      return "strong wind";
    case "Fog likely":
      return "fog";
    case "Low visibility":
      return "low visibility";
    case "Severe weather":
      return "severe weather";
    case "Extreme cold":
      return "extreme cold";
    case "Extreme heat":
      return "extreme heat";
    default:
      return verb.toLowerCase();
  }
}

export function precipPhrase(hour: HourReading, kind: ConditionKind, hail: boolean): string | null {
  let type: string | null = null;
  if (kind === "snow") type = "snow";
  else if (kind === "ice") type = "freezing rain";
  else if (hail) type = "hail";
  else if (kind === "rain" || hour.precipMm > 0.05) type = "rain";
  else if ((hour.precipProb ?? 0) >= 20) type = "rain";
  if (!type && (hour.precipProb ?? 0) < 10) return null;
  if (hour.precipProb == null) return type;
  return type ? `${Math.round(hour.precipProb)}% · ${type}` : `${Math.round(hour.precipProb)}%`;
}

export function hourCovering(hours: HourReading[], etaMs: number): HourReading | null {
  let chosen: HourReading | null = null;
  for (const hour of hours) {
    if (hour.time <= etaMs) chosen = hour;
    else break;
  }
  if (!chosen) return null;
  if (etaMs >= chosen.time + 3_600_000) return null;
  return chosen;
}

export function forecastDayCount(departureMs: number, now = Date.now()): number {
  const ahead = Math.ceil((departureMs - now) / 86_400_000);
  return Math.min(16, Math.max(2, ahead + 2));
}

export function forecastTooFar(departureMs: number, now = Date.now()): boolean {
  // Open-Meteo covers about 16 days; the form itself only offers the next 14 calendar days.
  return departureMs > now + 15 * 86_400_000 || departureMs < now - 36 * 3_600_000;
}

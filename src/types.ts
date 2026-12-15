export type Units = "imperial" | "metric";

export type ConditionKind =
  | "fair"
  | "rain"
  | "snow"
  | "ice"
  | "fog"
  | "wind"
  | "severe"
  | "unknown";

export type Hazard =
  | { kind: "snow"; heavy: boolean }
  | { kind: "ice"; freezingRain: boolean }
  | { kind: "rain" }
  | { kind: "wind"; gustKmh: number; windKmh: number }
  | { kind: "visibility"; meters: number }
  | { kind: "cold"; tempC: number }
  | { kind: "heat"; tempC: number }
  | { kind: "severe"; hail: boolean };

export type Place = {
  id: string;
  label: string;
  name: string;
  region: string;
  detail: string;
  lat: number;
  lon: number;
  countryCode: string;
  timeZone: string;
};

export type HourReading = {
  time: number;
  tempC: number;
  apparentC: number | null;
  precipProb: number | null;
  precipMm: number;
  rainMm: number;
  snowCm: number;
  code: number;
  windKmh: number;
  gustKmh: number;
  visibilityM: number | null;
};

export type Vertex = {
  lat: number;
  lon: number;
  distanceM: number;
  timeS: number;
};

export type ForecastPoint = {
  id: string;
  lat: number;
  lon: number;
  distanceM: number;
  travelSeconds: number;
  name: string;
  region: string;
  countryCode: string;
  timeZone: string;
  hours: HourReading[];
};

export type NwsAlert = {
  id: string;
  event: string;
  headline: string;
  severity: string;
  area: string;
  description: string;
  instruction: string;
  onset: string | null;
  ends: string | null;
};

export type PlannedTrip = {
  id: string;
  origin: Place;
  destination: Place;
  stops: Place[];
  distanceM: number;
  durationS: number;
  vertices: Vertex[];
  points: ForecastPoint[];
  alerts: NwsAlert[];
  alertsError: string | null;
  checksAlerts: boolean;
};

export type SavedTrip = {
  id: string;
  origin: Place;
  destination: Place;
  stops: Place[];
  departureMs: number;
  savedAt: number;
};

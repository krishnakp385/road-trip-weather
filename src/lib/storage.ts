import type { Place, PlannedTrip, SavedTrip, Units } from "../types";

const KEY = "road-trip-weather:v1";

export type Store = { units: Units; recent: SavedTrip[] };

export function loadStore(): Store {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { units: "imperial", recent: [] };
    const parsed = JSON.parse(raw) as Partial<Store>;
    return {
      units: parsed.units === "metric" ? "metric" : "imperial",
      recent: Array.isArray(parsed.recent) ? parsed.recent.slice(0, 8) : [],
    };
  } catch {
    return { units: "imperial", recent: [] };
  }
}

export function saveStore(store: Store): void {
  localStorage.setItem(KEY, JSON.stringify({ units: store.units, recent: store.recent.slice(0, 8) }));
}

export function rememberTrip(recent: SavedTrip[], trip: PlannedTrip, departureMs: number): SavedTrip[] {
  const saved: SavedTrip = {
    id: trip.id,
    origin: trip.origin,
    destination: trip.destination,
    stops: trip.stops,
    departureMs,
    savedAt: Date.now(),
  };
  const signature = routeSignature(saved);
  const next = [saved, ...recent.filter((item) => routeSignature(item) !== signature)];
  return next.slice(0, 8);
}

export function routeSignature(trip: { origin: Place; destination: Place; stops: Place[] }): string {
  return [trip.origin.label, ...trip.stops.map((stop) => stop.label), trip.destination.label].join(" → ");
}

export function tripLabel(trip: { origin: Place; destination: Place; stops: Place[] }): string {
  if (trip.stops.length === 0) return `${trip.origin.name} → ${trip.destination.name}`;
  return `${trip.origin.name} → ${trip.stops.length} stop${trip.stops.length === 1 ? "" : "s"} → ${trip.destination.name}`;
}

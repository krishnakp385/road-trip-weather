import { fetchAlerts } from "./alerts";
import { fetchForecasts } from "./forecast";
import { HOME_PLACE, reverseLocality, searchFirst, timeZoneAt } from "./geocode";
import { isAbort, mapPool, sleep } from "./http";
import { cleanPlaceName } from "./places";
import { fetchRoute } from "./route";
import { candidateDistances, nearestDistance, pointAt, selectSamplePoints, type NamedCandidate } from "./sample";
import { forecastTooFar } from "./weather";
import type { Place, PlannedTrip } from "../types";

export type StopInput = { text: string; place: Place | null };

export type PlanInput = {
  originText: string;
  origin: Place | null;
  destinationText: string;
  destination: Place | null;
  stops: StopInput[];
  departureMs: number;
};

const HOME_BIAS = { lat: HOME_PLACE.lat, lon: HOME_PLACE.lon };

export async function planTrip(
  input: PlanInput,
  signal: AbortSignal,
  onProgress: (message: string) => void,
): Promise<PlannedTrip> {
  if (forecastTooFar(input.departureMs)) {
    throw new Error("Pick a departure within the next 2 weeks. Hourly forecasts don't reach farther than that.");
  }
  onProgress("Finding places");
  const origin = await resolvePlace(input.origin, input.originText, HOME_BIAS, "a starting point", signal);
  const destination = await resolvePlace(input.destination, input.destinationText, origin, "a destination", signal);
  const stops: Place[] = [];
  for (const stop of input.stops) {
    if (!stop.text.trim() && !stop.place) continue;
    stops.push(await resolvePlace(stop.place, stop.text, origin, "that stop", signal));
  }
  if (stops.length === 0 && sameSpot(origin, destination)) {
    throw new Error("Pick a destination that's different from the start.");
  }
  onProgress("Routing the drive");
  const route = await fetchRoute([origin, ...stops, destination], signal);
  if (route.vertices.length < 2) throw new Error("That route didn't have enough road to follow.");
  onProgress("Naming towns along the route");
  const selected = await nameAndSelect(route.vertices, origin, destination, stops, signal);
  onProgress("Checking the hourly forecast");
  const forecasts = await fetchForecasts(selected, input.departureMs, signal);
  const points = selected.map((point, index) => ({
    id: `${Math.round(point.distanceM)}-${index}`,
    lat: point.lat,
    lon: point.lon,
    distanceM: point.distanceM,
    travelSeconds: point.travelSeconds,
    name: point.name,
    region: point.region,
    countryCode: point.countryCode,
    timeZone: forecasts[index]?.timeZone || timeZoneAt(point.lat, point.lon),
    hours: forecasts[index]?.hours ?? [],
  }));
  const checksAlerts = [origin, destination, ...stops].some(isUnitedStates) || points.some((point) => isUsCoord(point.lat, point.lon));
  let alerts: PlannedTrip["alerts"] = [];
  let alertsError: string | null = null;
  if (checksAlerts) {
    onProgress("Checking weather alerts");
    try {
      alerts = await fetchAlerts(points, signal);
    } catch (error) {
      if (isAbort(error)) throw error;
      alertsError = "Couldn't load National Weather Service alerts.";
    }
  }
  return {
    id: crypto.randomUUID(),
    origin,
    destination,
    stops,
    distanceM: route.distanceM,
    durationS: route.durationS,
    vertices: route.vertices,
    points,
    alerts,
    alertsError,
    checksAlerts,
  };
}

async function resolvePlace(
  place: Place | null,
  text: string,
  bias: { lat: number; lon: number },
  what: string,
  signal: AbortSignal,
): Promise<Place> {
  const trimmed = text.trim();
  if (place && place.label === trimmed) return place;
  if (!trimmed) throw new Error(`Enter ${what}.`);
  return searchFirst(trimmed, bias, signal);
}

function sameSpot(a: Place, b: Place): boolean {
  return Math.abs(a.lat - b.lat) < 0.02 && Math.abs(a.lon - b.lon) < 0.02;
}

function isUnitedStates(place: Place): boolean {
  if (place.countryCode) return place.countryCode === "US";
  return isUsCoord(place.lat, place.lon);
}

async function labelCandidate(candidate: NamedCandidate, signal: AbortSignal): Promise<NamedCandidate> {
  try {
    const place = await reverseLocality(candidate.lat, candidate.lon, signal);
    return {
      ...candidate,
      name: place.name,
      rawName: place.raw,
      region: place.region,
      countryCode: place.countryCode,
      isCity: place.isCity,
    };
  } catch (error) {
    if (isAbort(error)) throw error;
    return { ...candidate, name: "", rawName: "", region: "", countryCode: "", isCity: false };
  }
}

function isUsCoord(lat: number, lon: number): boolean {
  return lat > 18 && lat < 72 && lon > -170 && lon < -66;
}

async function nameAndSelect(
  vertices: PlannedTrip["vertices"],
  origin: Place,
  destination: Place,
  stops: Place[],
  signal: AbortSignal,
): Promise<NamedCandidate[]> {
  const total = vertices[vertices.length - 1]?.distanceM ?? 0;
  const drafts: NamedCandidate[] = candidateDistances(total).map((distanceM) => {
    const at = pointAt(vertices, distanceM);
    return {
      distanceM,
      lat: at.lat,
      lon: at.lon,
      travelSeconds: at.travelSeconds,
      name: "",
      rawName: "",
      region: "",
      countryCode: "",
      forced: false,
      isCity: false,
    };
  });
  const namedEnds = (candidate: NamedCandidate, place: Place, forced: boolean): NamedCandidate => ({
    ...candidate,
    name: place.name || cleanPlaceName(place.label.split(",")[0] ?? place.label),
    rawName: place.name,
    region: place.region,
    countryCode: place.countryCode,
    forced,
    isCity: true,
  });
  if (drafts.length) drafts[0] = namedEnds(drafts[0], origin, true);
  const last = drafts[drafts.length - 1];
  if (last) drafts[drafts.length - 1] = namedEnds(last, destination, true);
  for (const stop of stops) {
    const distanceM = nearestDistance(vertices, stop.lat, stop.lon);
    const at = pointAt(vertices, distanceM);
    drafts.push(namedEnds({ ...drafts[0], distanceM, lat: at.lat, lon: at.lon, travelSeconds: at.travelSeconds }, stop, true));
  }
  const needNames = drafts.filter((candidate) => !candidate.forced);
  const named = await mapPool(needNames, 3, 120, (candidate) => labelCandidate(candidate, signal), signal);
  let cursor = 0;
  const merged = drafts.map((candidate) => {
    if (candidate.forced) return candidate;
    const next = named[cursor];
    cursor += 1;
    return next ?? candidate;
  });
  for (const candidate of merged) {
    if (candidate.forced || candidate.name) continue;
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    await sleep(250, signal);
    const retried = await labelCandidate(candidate, signal);
    candidate.name = retried.name;
    candidate.rawName = retried.rawName;
    candidate.region = retried.region;
    candidate.countryCode = retried.countryCode;
    candidate.isCity = retried.isCity;
  }
  for (const candidate of merged) {
    if (candidate.name) continue;
    const miles = Math.max(1, Math.round(candidate.distanceM / 1609.344));
    candidate.name = `Mile ${miles}`;
    candidate.rawName = candidate.name;
  }
  const selected = selectSamplePoints(merged);
  if (selected.length === 0) throw new Error("Couldn't choose points along that route.");
  return selected;
}

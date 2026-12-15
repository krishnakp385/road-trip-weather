import { haversineM } from "./geo";
import { HOME_TZ } from "./time";
import { fetchText, isAbort } from "./http";
import {
  buildLabel,
  cleanPlaceName,
  localityFromReverse,
  scoreFeature,
  suggestionDetail,
  type PhotonProps,
} from "./places";
import { abbreviateRegion } from "./states";
import type { Place } from "../types";
import tzlookup from "tz-lookup";

type PhotonFeature = { geometry?: { coordinates?: [number, number] }; properties?: PhotonProps };

const cache = new Map<string, Place[]>();

export const HOME_PLACE: Place = {
  id: "home-troy",
  label: "Troy, MI",
  name: "Troy",
  region: "MI",
  detail: "Oakland County, Michigan",
  lat: 42.6056,
  lon: -83.1499,
  countryCode: "US",
  timeZone: HOME_TZ,
};

export function timeZoneAt(lat: number, lon: number): string {
  try {
    const zone = tzlookup(lat, lon);
    return zone || HOME_TZ;
  } catch {
    return HOME_TZ;
  }
}

function toScoredPlace(feature: PhotonFeature, query: string): { place: Place; score: number } | null {
  const props = feature.properties;
  const coords = feature.geometry?.coordinates;
  if (!props || !coords) return null;
  const [lon, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return null;
  const label = buildLabel(props);
  if (!label) return null;
  const name = cleanPlaceName(props.name || props.city || label.split(",")[0] || label);
  return {
    score: scoreFeature(props, query),
    place: {
      id: `${props.osm_type ?? "x"}:${props.osm_id ?? label}`,
      label,
      name,
      region: abbreviateRegion(props.state),
      detail: suggestionDetail(props),
      lat,
      lon,
      countryCode: (props.countrycode || "").toUpperCase(),
      timeZone: timeZoneAt(lat, lon),
    },
  };
}

export async function searchPlaces(
  query: string,
  bias: { lat: number; lon: number } | null,
  signal: AbortSignal,
): Promise<Place[]> {
  const q = query.trim();
  if (q.length < 2) return [];
  const key = `${q.toLowerCase()}|${bias ? `${bias.lat.toFixed(1)},${bias.lon.toFixed(1)}` : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const features = await loadPhotonFeatures(q, bias, signal);
  const ranked = features
    .map((feature) => toScoredPlace(feature, q))
    .filter((item): item is { place: Place; score: number } => Boolean(item))
    .map((item) => ({ ...item, score: item.score + proximityBonus(item.place.lat, item.place.lon, bias) }))
    .sort((a, b) => b.score - a.score);
  const seen = new Set<string>();
  const places: Place[] = [];
  for (const item of ranked) {
    const dedupe = item.place.label.toLowerCase();
    if (seen.has(dedupe)) continue;
    seen.add(dedupe);
    places.push(item.place);
    if (places.length === 5) break;
  }
  cache.set(key, places);
  return places;
}

function photonUrl(query: string, bias: { lat: number; lon: number } | null): string {
  const url = new URL("https://photon.komoot.io/api/");
  url.searchParams.set("q", query);
  url.searchParams.set("limit", "6");
  url.searchParams.set("lang", "en");
  if (bias) {
    url.searchParams.set("lat", String(bias.lat));
    url.searchParams.set("lon", String(bias.lon));
  }
  return url.toString();
}

async function loadPhotonFeatures(
  query: string,
  bias: { lat: number; lon: number } | null,
  signal: AbortSignal,
): Promise<PhotonFeature[]> {
  const urls = bias ? [photonUrl(query, null), photonUrl(query, bias)] : [photonUrl(query, null)];
  const texts = await Promise.all(
    urls.map(async (url) => {
      try {
        return await fetchText(url, signal, { Accept: "application/json" }, 12_000);
      } catch (error) {
        if (isAbort(error)) throw error;
        return "";
      }
    }),
  );
  const features: PhotonFeature[] = [];
  for (const text of texts) {
    if (!text.trim().startsWith("{")) continue;
    const body = JSON.parse(text) as { features?: PhotonFeature[] };
    features.push(...(body.features ?? []));
  }
  if (features.length === 0) throw new Error("Place search is unavailable right now. Try again in a moment.");
  return features;
}

export function proximityBonus(lat: number, lon: number, bias: { lat: number; lon: number } | null): number {
  if (!bias) return 0;
  const miles = haversineM(lat, lon, bias.lat, bias.lon) / 1609.344;
  if (miles < 40) return 14;
  if (miles < 120) return 8;
  if (miles < 250) return 3;
  return 0;
}

export async function searchFirst(
  query: string,
  bias: { lat: number; lon: number } | null,
  signal: AbortSignal,
): Promise<Place> {
  const places = await searchPlaces(query, bias, signal);
  if (places.length === 0) throw new Error(`Couldn't find “${query.trim()}”. Try a city or a street address.`);
  return places[0];
}

export async function reverseLocality(
  lat: number,
  lon: number,
  signal: AbortSignal,
): Promise<{ raw: string; name: string; region: string; countryCode: string; isCity: boolean }> {
  const url = `https://photon.komoot.io/reverse?lat=${lat.toFixed(5)}&lon=${lon.toFixed(5)}&lang=en`;
  const text = await fetchText(url, signal, { Accept: "application/json" }, 12_000);
  if (!text.trim().startsWith("{")) throw new Error("Reverse geocoding failed.");
  const body = JSON.parse(text) as { features?: PhotonFeature[] };
  const props = body.features?.[0]?.properties;
  if (!props) return { raw: "Along the route", name: "Along the route", region: "", countryCode: "", isCity: false };
  return localityFromReverse(props);
}

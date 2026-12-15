import { abbreviateRegion } from "./states";

export type PhotonProps = {
  osm_type?: string;
  osm_id?: number;
  osm_key?: string;
  osm_value?: string;
  name?: string;
  street?: string;
  housenumber?: string;
  city?: string;
  state?: string;
  county?: string;
  country?: string;
  countrycode?: string;
  locality?: string;
  type?: string;
};

const PLACE_RANK: Record<string, number> = {
  city: 50,
  town: 42,
  village: 36,
  municipality: 34,
  hamlet: 28,
  suburb: 24,
  locality: 22,
  county: 16,
  state: 14,
};

const POI_VALUES = new Set([
  "school",
  "university",
  "college",
  "aerodrome",
  "cafe",
  "restaurant",
  "fast_food",
  "fuel",
  "parking",
  "station",
]);

export function cleanPlaceName(raw: string): string {
  return raw
    .replace(/\s+charter township$/i, "")
    .replace(/\s+township$/i, "")
    .replace(/\s+census designated place$/i, "")
    .replace(/^charter township of\s+/i, "")
    .replace(/^township of\s+/i, "")
    .trim();
}

export function isCityName(raw: string): boolean {
  return Boolean(raw) && !/township/i.test(raw);
}

export function scoreFeature(props: PhotonProps, query: string): number {
  const q = query.toLowerCase().replace(/,/g, " ").replace(/\s+/g, " ").trim();
  const name = (props.name || "").toLowerCase();
  const state = (props.state || "").toLowerCase();
  let score = PLACE_RANK[props.osm_value ?? ""] ?? 0;
  if (props.osm_key === "place") score += 12;
  const first = q.split(" ")[0] ?? "";
  if (name && (q.startsWith(name) || name.startsWith(first))) score += 18;
  if ((props.countrycode || "").toUpperCase() === "US") score += 6;
  if (state && q.includes(state)) score += 14;
  const abbr = abbreviateRegion(props.state).toLowerCase();
  if (abbr && new RegExp(`\\b${abbr}\\b`, "i").test(query)) score += 16;
  if (/\d/.test(query) && (props.housenumber || props.street)) score += 30;
  if (!/\d/.test(query) && POI_VALUES.has(props.osm_value ?? "")) score -= 28;
  return score;
}

function joinParts(parts: Array<string | undefined>): string {
  const out: string[] = [];
  for (const part of parts) {
    const value = part?.trim();
    if (!value) continue;
    if (out[out.length - 1]?.toLowerCase() === value.toLowerCase()) continue;
    out.push(value);
  }
  return out.join(", ");
}

export function buildLabel(props: PhotonProps): string {
  const region = abbreviateRegion(props.state);
  const country = props.countrycode && props.countrycode.toUpperCase() !== "US" ? props.country : "";
  const placeLike =
    props.osm_key === "place" ||
    ["city", "town", "village", "hamlet", "suburb", "locality", "municipality", "county", "state"].includes(
      props.osm_value ?? "",
    );
  if (placeLike) return joinParts([props.name, region, country]);
  if (props.housenumber && props.street) {
    return joinParts([`${props.housenumber} ${props.street}`, props.city, region, country]);
  }
  return joinParts([props.name || props.street || props.city, props.city, region, country]);
}

export function suggestionDetail(props: PhotonProps): string {
  const county = props.county ? (props.county.toLowerCase().includes("county") ? props.county : `${props.county} County`) : "";
  const country = props.countrycode && props.countrycode.toUpperCase() !== "US" ? props.country : props.state ? "" : props.country;
  return joinParts([county, props.state, country]);
}

const ROAD_NAME = /\b(road|street|avenue|lane|drive|trail|highway|route|way|boulevard|court|circle|parkway|pike)\b/i;

export function localityFromReverse(props: PhotonProps): {
  raw: string;
  name: string;
  region: string;
  countryCode: string;
  isCity: boolean;
} {
  const city = props.city || props.locality || "";
  const county = (props.county || "").replace(/\s+county$/i, "");
  const usableCity = Boolean(city) && !ROAD_NAME.test(city);
  const raw = usableCity ? city : county || "Along the route";
  return {
    raw,
    name: cleanPlaceName(raw) || "Along the route",
    region: abbreviateRegion(props.state),
    countryCode: (props.countrycode || "").toUpperCase(),
    isCity: usableCity && isCityName(city),
  };
}

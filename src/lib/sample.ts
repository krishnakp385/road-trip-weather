import { haversineM } from "./geo";
import type { Vertex } from "../types";

const MILE = 1609.344;
const MAX_GAP_MILES = 34;
const CITY_GAP_MILES = 18;

export type NamedCandidate = {
  distanceM: number;
  lat: number;
  lon: number;
  travelSeconds: number;
  name: string;
  rawName: string;
  region: string;
  countryCode: string;
  forced: boolean;
  isCity: boolean;
};

type AnnotationLeg = { distance: number[]; duration: number[] };

export function profileFromAnnotations(coordinates: [number, number][], legs: AnnotationLeg[]): Vertex[] {
  const segmentCount = legs.reduce((n, leg) => n + leg.distance.length, 0);
  if (coordinates.length < 2 || coordinates.length !== segmentCount + 1) {
    const duration = legs.reduce((n, leg) => n + leg.duration.reduce((a, b) => a + b, 0), 0);
    return profileByGeometry(coordinates, duration);
  }
  const vertices: Vertex[] = [
    { lon: coordinates[0][0], lat: coordinates[0][1], distanceM: 0, timeS: 0 },
  ];
  let cursor = 0;
  let distanceM = 0;
  let timeS = 0;
  for (const leg of legs) {
    const count = Math.min(leg.distance.length, leg.duration.length);
    for (let i = 0; i < count; i++) {
      cursor += 1;
      distanceM += leg.distance[i] ?? 0;
      timeS += leg.duration[i] ?? 0;
      const coord = coordinates[cursor];
      if (!coord) break;
      vertices.push({ lon: coord[0], lat: coord[1], distanceM, timeS });
    }
  }
  return vertices;
}

export function profileByGeometry(coordinates: [number, number][], durationS: number): Vertex[] {
  const vertices: Vertex[] = [
    { lon: coordinates[0][0], lat: coordinates[0][1], distanceM: 0, timeS: 0 },
  ];
  let distanceM = 0;
  for (let i = 1; i < coordinates.length; i++) {
    distanceM += haversineM(coordinates[i - 1][1], coordinates[i - 1][0], coordinates[i][1], coordinates[i][0]);
    vertices.push({ lon: coordinates[i][0], lat: coordinates[i][1], distanceM, timeS: 0 });
  }
  const total = vertices[vertices.length - 1]?.distanceM ?? 0;
  if (total <= 0) return vertices;
  for (const vertex of vertices) vertex.timeS = (vertex.distanceM / total) * durationS;
  return vertices;
}

export function pointAt(vertices: Vertex[], distanceM: number): { lat: number; lon: number; travelSeconds: number } {
  const last = vertices[vertices.length - 1];
  if (!last) return { lat: 0, lon: 0, travelSeconds: 0 };
  const target = Math.min(Math.max(distanceM, 0), last.distanceM);
  for (let i = 1; i < vertices.length; i++) {
    if (vertices[i].distanceM >= target) {
      const a = vertices[i - 1];
      const b = vertices[i];
      const span = b.distanceM - a.distanceM || 1;
      const t = (target - a.distanceM) / span;
      return {
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        travelSeconds: a.timeS + (b.timeS - a.timeS) * t,
      };
    }
  }
  return { lat: last.lat, lon: last.lon, travelSeconds: last.timeS };
}

export function nearestDistance(vertices: Vertex[], lat: number, lon: number): number {
  let best = vertices[0]?.distanceM ?? 0;
  let bestD = Infinity;
  for (const vertex of vertices) {
    const d = haversineM(lat, lon, vertex.lat, vertex.lon);
    if (d < bestD) {
      bestD = d;
      best = vertex.distanceM;
    }
  }
  return best;
}

/** Reverse-geocode candidates about every 17 miles, capped so a long drive stays polite. */
export function candidateDistances(totalM: number): number[] {
  if (totalM <= 500) return [0, totalM].filter((d, i, all) => all.indexOf(d) === i);
  const maxSteps = 15;
  let step = 17 * MILE;
  if (totalM / step > maxSteps) step = totalM / maxSteps;
  const out = [0];
  for (let d = step; d < totalM - 0.35 * step; d += step) out.push(d);
  if (totalM - out[out.length - 1] > 400) out.push(totalM);
  else out[out.length - 1] = totalM;
  return out;
}

export function selectSamplePoints(candidates: NamedCandidate[]): NamedCandidate[] {
  const sorted = [...candidates].sort(
    (a, b) => a.distanceM - b.distanceM || Number(b.forced) - Number(a.forced),
  );
  const kept: NamedCandidate[] = [];
  for (const candidate of sorted) {
    if (kept.length === 0) {
      kept.push(candidate);
      continue;
    }
    const prev = kept[kept.length - 1];
    const gap = (candidate.distanceM - prev.distanceM) / MILE;
    const sameName = candidate.name.toLowerCase() === prev.name.toLowerCase();
    if (candidate.forced) {
      if (gap < 0.7 && sameName) continue;
      kept.push(candidate);
      continue;
    }
    const cityBreak = candidate.isCity && !sameName && gap >= CITY_GAP_MILES;
    const gapBreak = gap >= MAX_GAP_MILES;
    if (!cityBreak && !gapBreak) continue;
    if (sameName && gap < MAX_GAP_MILES) continue;
    kept.push(candidate);
  }
  return thin(kept, 14);
}

function thin(kept: NamedCandidate[], max: number): NamedCandidate[] {
  const out = [...kept];
  while (out.length > max) {
    let drop = -1;
    let best = Infinity;
    for (let i = 1; i < out.length - 1; i++) {
      if (out[i].forced) continue;
      const gap = out[i].distanceM - out[i - 1].distanceM;
      const score = gap + (out[i].isCity ? MILE * 12 : 0);
      if (score < best) {
        best = score;
        drop = i;
      }
    }
    if (drop < 0) break;
    out.splice(drop, 1);
  }
  return out;
}

export function sliceLine(vertices: Vertex[], startM: number, endM: number): [number, number][] {
  if (vertices.length === 0 || endM <= startM) return [];
  const a = pointAt(vertices, startM);
  const b = pointAt(vertices, endM);
  const coords: [number, number][] = [[a.lat, a.lon]];
  for (const vertex of vertices) {
    if (vertex.distanceM > startM + 1 && vertex.distanceM < endM - 1) {
      const prev = coords[coords.length - 1];
      if (haversineM(prev[0], prev[1], vertex.lat, vertex.lon) >= 220) coords.push([vertex.lat, vertex.lon]);
    }
  }
  const last = coords[coords.length - 1];
  if (!last || haversineM(last[0], last[1], b.lat, b.lon) > 15) coords.push([b.lat, b.lon]);
  return coords;
}

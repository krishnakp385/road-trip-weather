import { fetchText, withRetry } from "./http";
import { profileFromAnnotations } from "./sample";
import type { Place, Vertex } from "../types";

export type RouteGeometry = {
  distanceM: number;
  durationS: number;
  vertices: Vertex[];
};

type OsrmRoute = {
  distance: number;
  duration: number;
  geometry?: { coordinates?: [number, number][] };
  legs?: Array<{
    distance: number;
    duration: number;
    annotation?: { distance?: number[]; duration?: number[] };
  }>;
};

export async function fetchRoute(places: Place[], signal: AbortSignal): Promise<RouteGeometry> {
  return withRetry(() => fetchRouteOnce(places, signal));
}

async function fetchRouteOnce(places: Place[], signal: AbortSignal): Promise<RouteGeometry> {
  const coords = places.map((place) => `${place.lon.toFixed(5)},${place.lat.toFixed(5)}`).join(";");
  const url = `https://router.project-osrm.org/route/v1/driving/${coords}?overview=full&geometries=geojson&steps=false&annotations=duration,distance`;
  const text = await fetchText(url, signal, { Accept: "application/json" }, 30_000);
  const body = JSON.parse(text) as { code?: string; routes?: OsrmRoute[] };
  if (body.code === "NoRoute") throw new Error("No driving route between those places.");
  const route = body.routes?.[0];
  if (body.code !== "Ok" || !route?.geometry?.coordinates?.length) {
    throw new Error("The routing service didn't return a drive. Try again in a moment.");
  }
  const legs = (route.legs ?? []).map((leg) => ({
    distance: leg.annotation?.distance ?? [],
    duration: leg.annotation?.duration ?? [],
  }));
  const vertices = profileFromAnnotations(route.geometry.coordinates, legs);
  const last = vertices[vertices.length - 1];
  return {
    distanceM: route.distance || last?.distanceM || 0,
    durationS: route.duration || last?.timeS || 0,
    vertices,
  };
}

import { fetchText, withRetry } from "./http";
import { forecastDayCount } from "./weather";
import type { HourReading } from "../types";

type MeteoBody = {
  latitude?: number;
  longitude?: number;
  timezone?: string;
  hourly_units?: Record<string, string>;
  hourly?: Record<string, Array<number | null>>;
};

function asNumber(value: number | null | undefined, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function toC(value: number, unit: string | undefined): number {
  if (unit === "°F") return ((value - 32) * 5) / 9;
  return value;
}

function toMm(value: number, unit: string | undefined): number {
  if (unit === "inch") return value * 25.4;
  return value;
}

function toCm(value: number, unit: string | undefined): number {
  if (unit === "inch") return value * 2.54;
  return value;
}

function toKmh(value: number, unit: string | undefined): number {
  if (unit === "mph") return value / 0.621371;
  if (unit === "m/s") return value * 3.6;
  return value;
}

function toMeters(value: number, unit: string | undefined): number {
  if (unit === "ft") return value * 0.3048;
  return value;
}

export function parseForecastBody(body: MeteoBody, fallbackZone: string): { timeZone: string; hours: HourReading[] } {
  const hourly = body.hourly;
  const units = body.hourly_units ?? {};
  if (!hourly?.time?.length) return { timeZone: body.timezone || fallbackZone, hours: [] };
  const hours: HourReading[] = [];
  for (let i = 0; i < hourly.time.length; i++) {
    const stamp = hourly.time[i];
    const temp = hourly.temperature_2m?.[i];
    const code = hourly.weather_code?.[i];
    if (typeof stamp !== "number" || typeof temp !== "number" || typeof code !== "number") continue;
    const apparent = hourly.apparent_temperature?.[i];
    const prob = hourly.precipitation_probability?.[i];
    const vis = hourly.visibility?.[i];
    hours.push({
      time: stamp * 1000,
      tempC: toC(temp, units.temperature_2m),
      apparentC: typeof apparent === "number" ? toC(apparent, units.apparent_temperature) : null,
      precipProb: typeof prob === "number" ? prob : null,
      precipMm: toMm(asNumber(hourly.precipitation?.[i]), units.precipitation),
      rainMm: toMm(asNumber(hourly.rain?.[i]), units.rain),
      snowCm: toCm(asNumber(hourly.snowfall?.[i]), units.snowfall),
      code,
      windKmh: toKmh(asNumber(hourly.wind_speed_10m?.[i]), units.wind_speed_10m),
      gustKmh: toKmh(asNumber(hourly.wind_gusts_10m?.[i], asNumber(hourly.wind_speed_10m?.[i])), units.wind_gusts_10m),
      visibilityM: typeof vis === "number" ? toMeters(vis, units.visibility) : null,
    });
  }
  hours.sort((a, b) => a.time - b.time);
  const zone = body.timezone && body.timezone.includes("/") ? body.timezone : fallbackZone;
  return { timeZone: zone, hours };
}

export async function fetchForecasts(
  points: Array<{ lat: number; lon: number; timeZone?: string }>,
  departureMs: number,
  signal: AbortSignal,
): Promise<Array<{ timeZone: string; hours: HourReading[] }>> {
  return withRetry(() => fetchForecastsOnce(points, departureMs, signal));
}

async function fetchForecastsOnce(
  points: Array<{ lat: number; lon: number; timeZone?: string }>,
  departureMs: number,
  signal: AbortSignal,
): Promise<Array<{ timeZone: string; hours: HourReading[] }>> {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", points.map((p) => p.lat.toFixed(4)).join(","));
  url.searchParams.set("longitude", points.map((p) => p.lon.toFixed(4)).join(","));
  url.searchParams.set(
    "hourly",
    "temperature_2m,apparent_temperature,precipitation_probability,precipitation,rain,snowfall,weather_code,wind_speed_10m,wind_gusts_10m,visibility",
  );
  url.searchParams.set("temperature_unit", "celsius");
  url.searchParams.set("wind_speed_unit", "kmh");
  url.searchParams.set("precipitation_unit", "mm");
  url.searchParams.set("timezone", "auto");
  url.searchParams.set("timeformat", "unixtime");
  url.searchParams.set("forecast_days", String(forecastDayCount(departureMs)));
  if (departureMs < Date.now() - 3 * 3_600_000) url.searchParams.set("past_days", "1");
  const text = await fetchText(url.toString(), signal, { Accept: "application/json" }, 30_000);
  const parsed = JSON.parse(text) as MeteoBody | MeteoBody[];
  const list = Array.isArray(parsed) ? parsed : [parsed];
  if (list.length !== points.length) throw new Error("The forecast came back incomplete. Try again.");
  return list.map((body, i) => parseForecastBody(body, points[i]?.timeZone || "America/Detroit"));
}

import type { Hazard, Units } from "../types";

export function tempNumber(celsius: number, units: Units): number {
  const value = units === "imperial" ? (celsius * 9) / 5 + 32 : celsius;
  return Math.round(value);
}

export function tempSuffix(units: Units): string {
  return units === "imperial" ? "°F" : "°C";
}

export function formatTemp(celsius: number, units: Units): string {
  return `${tempNumber(celsius, units)}${tempSuffix(units)}`;
}

export function formatDistance(meters: number, units: Units): string {
  if (units === "imperial") {
    const miles = meters / 1609.344;
    if (miles < 10) return `${miles.toFixed(1)} mi`;
    return `${Math.round(miles)} mi`;
  }
  const km = meters / 1000;
  if (km < 10) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export function formatSpeed(kmh: number, units: Units): string {
  const value = units === "imperial" ? kmh * 0.621371 : kmh;
  const unit = units === "imperial" ? "mph" : "km/h";
  return `${Math.round(value)} ${unit}`;
}

export function formatVisibility(meters: number, units: Units): string {
  if (units === "imperial") {
    const miles = meters / 1609.344;
    if (miles < 0.1) return "under 0.1 mi";
    return `${miles < 10 ? miles.toFixed(1) : Math.round(miles)} mi`;
  }
  const km = meters / 1000;
  if (km < 0.1) return "under 0.1 km";
  return `${km < 10 ? km.toFixed(1) : Math.round(km)} km`;
}

export function formatPrecipAmount(mm: number, units: Units): string {
  if (mm <= 0) return units === "imperial" ? "0 in" : "0 mm";
  if (units === "imperial") {
    const inches = mm / 25.4;
    if (inches < 0.01) return "<0.01 in";
    return `${inches.toFixed(2)} in`;
  }
  if (mm < 0.1) return "<0.1 mm";
  return `${mm < 10 ? mm.toFixed(1) : Math.round(mm)} mm`;
}

export function formatDuration(seconds: number): string {
  const mins = Math.max(0, Math.round(seconds / 60));
  const hours = Math.floor(mins / 60);
  const minutes = mins % 60;
  if (hours <= 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} hr`;
  return `${hours} hr ${minutes} min`;
}

export function formatHazard(hazard: Hazard, units: Units): string {
  switch (hazard.kind) {
    case "snow":
      return hazard.heavy ? "Heavy snow" : "Snow";
    case "ice":
      return hazard.freezingRain ? "Freezing rain" : "Icy roads possible";
    case "rain":
      return "Heavy rain";
    case "wind": {
      const gust = units === "imperial" ? hazard.gustKmh * 0.621371 : hazard.gustKmh;
      const unit = units === "imperial" ? "mph" : "km/h";
      return `High winds, gusts ${Math.round(gust)} ${unit}`;
    }
    case "visibility":
      return `Low visibility, ${formatVisibility(hazard.meters, units)}`;
    case "cold":
      return `Extreme cold, ${formatTemp(hazard.tempC, units)}`;
    case "heat":
      return `Extreme heat, ${formatTemp(hazard.tempC, units)}`;
    case "severe":
      return hazard.hail ? "Thunderstorms with hail" : "Thunderstorms";
  }
}

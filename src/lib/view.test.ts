import { describe, expect, it } from "vitest";
import type { HourReading, PlannedTrip } from "../types";
import { summarize, suggestDeparture, type ViewPoint } from "./view";

function point(partial: Pick<ViewPoint, "shortName" | "around" | "kind"> & Partial<ViewPoint>): ViewPoint {
  return {
    id: partial.shortName,
    lat: 0,
    lon: 0,
    title: partial.shortName,
    timeZone: "America/Detroit",
    timeLabel: "",
    etaMs: 0,
    dayLabel: "",
    tempLabel: null,
    feelsLabel: null,
    conditionLabel: "",
    precipLabel: null,
    amountLabel: null,
    windLabel: null,
    visLabel: null,
    progressLabel: "",
    hazards: [],
    missing: false,
    tempC: 0,
    rawHazards: [],
    ...partial,
  };
}

function reading(time: number, code: number): HourReading {
  return {
    time,
    tempC: code === 73 ? -2 : 2,
    apparentC: code === 73 ? -6 : 1,
    precipProb: code === 73 ? 80 : 0,
    precipMm: code === 73 ? 0.8 : 0,
    rainMm: 0,
    snowCm: code === 73 ? 0.5 : 0,
    code,
    windKmh: 12,
    gustKmh: 16,
    visibilityM: 18_000,
  };
}

describe("summary and departure advice", () => {
  it("describes a snowy stop and a dry remainder in one line", () => {
    const summary = summarize(
      [
        point({ shortName: "Troy", around: "8 AM", kind: "fair", tempC: 0 }),
        point({ shortName: "Kalamazoo", around: "3 PM", kind: "snow", tempC: -2 }),
        point({ shortName: "Chicago", around: "6 PM", kind: "fair", tempC: 1 }),
      ],
      "imperial",
    );
    expect(summary.text).toBe("Snow likely near Kalamazoo around 3 PM; otherwise dry.");
  });

  it("suggests leaving earlier when the chosen hour is the snowy one", () => {
    const base = Date.UTC(2026, 11, 16, 13, 0, 0);
    const hours: HourReading[] = [];
    for (let offset = -8; offset <= 10; offset++) hours.push(reading(base + offset * 3_600_000, offset === 0 ? 73 : 0));
    const trip = {
      origin: { timeZone: "America/Detroit", name: "Troy" },
      points: [
        {
          name: "Kalamazoo",
          travelSeconds: 0,
          hours,
        },
      ],
    } as PlannedTrip;
    const suggestion = suggestDeparture(trip, base, base - 24 * 3_600_000);
    expect(suggestion?.better).toBe(true);
    expect(suggestion?.text).toContain("7:00 AM");
    expect(suggestion?.text.toLowerCase()).toContain("avoids snow");
    expect(suggestion?.text).toContain("Kalamazoo");
  });

  it("does not pretend there is a better time when snow stays all day", () => {
    const base = Date.UTC(2026, 11, 16, 13, 0, 0);
    const hours: HourReading[] = [];
    for (let offset = -8; offset <= 10; offset++) hours.push(reading(base + offset * 3_600_000, 73));
    const trip = {
      origin: { timeZone: "America/Detroit" },
      points: [{ name: "Kalamazoo", travelSeconds: 0, hours }],
    } as PlannedTrip;
    const suggestion = suggestDeparture(trip, base, base - 24 * 3_600_000);
    expect(suggestion?.better).toBe(false);
    expect(suggestion?.text).toMatch(/Hazards stay/i);
  });
});

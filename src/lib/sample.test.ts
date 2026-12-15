import { describe, expect, it } from "vitest";
import { candidateDistances, pointAt, profileFromAnnotations, selectSamplePoints, type NamedCandidate } from "./sample";

const MILE = 1609.344;

function candidate(miles: number, name: string, isCity: boolean, forced = false): NamedCandidate {
  return {
    distanceM: miles * MILE,
    lat: 42,
    lon: -84,
    travelSeconds: miles * 60,
    name,
    rawName: name,
    region: "MI",
    countryCode: "US",
    forced,
    isCity,
  };
}

describe("route sampling", () => {
  it("builds travel time from OSRM segment annotations", () => {
    const vertices = profileFromAnnotations(
      [
        [-83, 42],
        [-83.1, 42],
        [-83.2, 42],
      ],
      [{ distance: [1000, 1000], duration: [40, 80] }],
    );
    expect(vertices).toHaveLength(3);
    expect(vertices[2].distanceM).toBe(2000);
    expect(vertices[2].timeS).toBe(120);
    const mid = pointAt(vertices, 1000);
    expect(mid.travelSeconds).toBe(40);
    expect(mid.lon).toBeCloseTo(-83.1, 4);
  });

  it("keeps cities between the regular mileage samples", () => {
    const selected = selectSamplePoints([
      candidate(0, "Troy", true, true),
      candidate(17, "Troy", true),
      candidate(34, "Detroit", true),
      candidate(51, "Ann Arbor", false),
      candidate(68, "Ann Arbor", false),
      candidate(120, "Kalamazoo", true),
      candidate(295, "Chicago", true, true),
    ]);
    expect(selected.map((point) => point.name)).toEqual(["Troy", "Detroit", "Ann Arbor", "Kalamazoo", "Chicago"]);
  });

  it("spaces a Troy-to-Chicago length drive densely enough to name towns", () => {
    const total = 295 * MILE;
    const distances = candidateDistances(total);
    expect(distances[0]).toBe(0);
    expect(distances[distances.length - 1]).toBeCloseTo(total, 0);
    expect(distances.length).toBeGreaterThanOrEqual(8);
    expect(distances.length).toBeLessThanOrEqual(16);
  });
});

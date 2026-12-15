import { describe, expect, it } from "vitest";
import {
  clampDepartureDate,
  departureDayOptions,
  departureWindowBounds,
  fieldsFromUtc,
  formatClock,
  zonedTimeToUtc,
  zonedTimeToUtcFromFields,
} from "./time";

describe("time zones", () => {
  it("treats a winter morning in Detroit as Eastern Standard Time", () => {
    const instant = zonedTimeToUtc(2026, 12, 16, 8, 0, "America/Detroit");
    expect(instant.toISOString()).toBe("2026-12-16T13:00:00.000Z");
    expect(formatClock(instant, "America/Detroit")).toContain("8:00 AM");
    expect(formatClock(instant, "America/Detroit")).toMatch(/EST|GMT-5/);
  });

  it("treats a summer morning in Detroit as Eastern Daylight Time", () => {
    const instant = zonedTimeToUtc(2026, 7, 16, 8, 0, "America/Detroit");
    expect(instant.toISOString()).toBe("2026-07-16T12:00:00.000Z");
  });

  it("keeps Chicago an hour behind Detroit in December", () => {
    const instant = zonedTimeToUtc(2026, 12, 16, 8, 0, "America/Chicago");
    expect(instant.toISOString()).toBe("2026-12-16T14:00:00.000Z");
    expect(formatClock(instant, "America/Chicago")).toContain("8:00 AM");
  });

  it("round-trips a wall clock through UTC", () => {
    const fields = fieldsFromUtc(Date.UTC(2026, 11, 16, 18, 30), "America/Chicago");
    const back = zonedTimeToUtcFromFields(fields.date, fields.time, "America/Chicago");
    expect(back.toISOString()).toBe("2026-12-16T18:30:00.000Z");
  });

  it("lists fourteen departure days starting today in Detroit", () => {
    const now = Date.UTC(2026, 11, 14, 20, 0, 0); // Dec 14 evening EST
    const days = departureDayOptions("America/Detroit", now);
    expect(days).toHaveLength(14);
    expect(days[0]).toMatchObject({ date: "2026-12-14", isToday: true, label: "Today" });
    expect(days[1]).toMatchObject({ date: "2026-12-15", isTomorrow: true, label: "Tomorrow" });
    expect(days[13].date).toBe("2026-12-27");
    const bounds = departureWindowBounds("America/Detroit", now);
    expect(bounds).toEqual({ min: "2026-12-14", max: "2026-12-27" });
    expect(clampDepartureDate("2026-12-01", "America/Detroit", now)).toBe("2026-12-14");
    expect(clampDepartureDate("2027-01-10", "America/Detroit", now)).toBe("2026-12-27");
  });
});

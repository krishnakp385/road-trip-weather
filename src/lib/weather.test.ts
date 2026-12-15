import { describe, expect, it } from "vitest";
import type { HourReading } from "../types";
import { classifyHour, hourCovering, summaryVerb } from "./weather";

function hour(partial: Partial<HourReading> & Pick<HourReading, "code" | "tempC">): HourReading {
  return {
    time: 0,
    apparentC: partial.tempC,
    precipProb: 0,
    precipMm: 0,
    rainMm: 0,
    snowCm: 0,
    windKmh: 10,
    gustKmh: 14,
    visibilityM: 20_000,
    ...partial,
  };
}

describe("classifyHour", () => {
  it("marks snow, ice, freezing rain, heavy rain, wind, fog, and storms", () => {
    expect(classifyHour(hour({ code: 73, tempC: -2, snowCm: 0.4 })).kind).toBe("snow");
    expect(classifyHour(hour({ code: 66, tempC: -1 })).kind).toBe("ice");
    const freezing = classifyHour(hour({ code: 61, tempC: -1, precipMm: 1, rainMm: 1, precipProb: 70 }));
    expect(freezing.kind).toBe("ice");
    expect(freezing.hazards.some((item) => item.kind === "ice")).toBe(true);
    const heavy = classifyHour(hour({ code: 65, tempC: 8, precipMm: 6, precipProb: 90 }));
    expect(heavy.kind).toBe("rain");
    expect(heavy.hazards.some((item) => item.kind === "rain")).toBe(true);
    expect(classifyHour(hour({ code: 0, tempC: 4, gustKmh: 80 })).kind).toBe("wind");
    expect(classifyHour(hour({ code: 0, tempC: 4, gustKmh: 30 })).kind).toBe("fair");
    expect(classifyHour(hour({ code: 45, tempC: 2 })).kind).toBe("fog");
    expect(classifyHour(hour({ code: 95, tempC: 18 })).kind).toBe("severe");
  });

  it("warns on extreme cold without painting the hour as a storm", () => {
    const cold = classifyHour(hour({ code: 0, tempC: -20 }));
    expect(cold.kind).toBe("fair");
    expect(summaryVerb(cold.kind, cold.hazards)).toBe("Extreme cold");
  });

  it("uses the clock hour that contains the arrival", () => {
    const hours = [hour({ time: 1_000, code: 0, tempC: 1 }), hour({ time: 3_700_000, code: 73, tempC: -1 })];
    expect(hourCovering(hours, 1_800_000)?.code).toBe(0);
    expect(hourCovering(hours, 4_000_000)?.code).toBe(73);
    expect(hourCovering(hours, 8_000_000)).toBeNull();
  });
});

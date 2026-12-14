import { describe, expect, it } from "vitest";
import { savings, waveEstimate } from "@/lib/analytics/effect";

describe("savings", () => {
  it("defaults match the numbers quoted in the intro and the guide (60 h, 15 000 ₴ a month, 180 000 ₴ a year)", () => {
    const s = savings({});
    expect(s.month).toMatchObject({ savedHours: 60, savedMoney: 15_000 });
    expect(s.year.savedMoney).toBe(180_000);
    const w = waveEstimate(50);
    expect(w.manualMinutes / 60).toBeGreaterThan(15); // "16 годин на хвилю"
    expect(w.toolMinutes / 60).toBeLessThan(2); // "менше 2"
  });

  it("scales with the hourly rate and the monthly volume", () => {
    const base = savings({ hourlyRate: 200, bloggersPerMonth: 100 });
    const double = savings({ hourlyRate: 400, bloggersPerMonth: 100 });
    const more = savings({ hourlyRate: 200, bloggersPerMonth: 200 });
    expect(double.month.savedMoney).toBeCloseTo(base.month.savedMoney * 2, -1);
    expect(more.month.savedHours).toBeCloseTo(base.month.savedHours * 2, -1);
    expect(base.month.manualHours).toBeGreaterThan(base.month.toolHours);
  });
});

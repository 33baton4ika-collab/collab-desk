import { describe, expect, it } from "vitest";
import { benjaminiHochberg, normCdf, twoProportionTest, wilson } from "@/lib/analytics/stats";

describe("wilson", () => {
  it("matches reference values", () => {
    // 10/100 → [0.0552, 0.1744] (standard textbook example)
    const w = wilson(10, 100);
    expect(w.low).toBeCloseTo(0.0552, 3);
    expect(w.high).toBeCloseTo(0.1744, 3);
  });
  it("stays inside [0,1] and is wide for tiny samples", () => {
    const w = wilson(3, 3);
    expect(w.high).toBe(1);
    expect(w.low).toBeGreaterThan(0.3);
    expect(w.low).toBeLessThan(0.5); // 3 of 3 is NOT proof of a 100% reply rate
    expect(wilson(0, 0)).toEqual({ rate: 0, low: 0, high: 1 });
  });
});

describe("normCdf / twoProportionTest", () => {
  it("normCdf is accurate", () => {
    expect(normCdf(0)).toBeCloseTo(0.5, 6);
    expect(normCdf(1.96)).toBeCloseTo(0.975, 3);
    expect(normCdf(-1.96)).toBeCloseTo(0.025, 3);
  });
  it("finds a real difference and ignores noise", () => {
    expect(twoProportionTest(40, 100, 20, 100).p).toBeLessThan(0.01);
    expect(twoProportionTest(11, 50, 10, 50).p).toBeGreaterThan(0.5);
  });
});

describe("benjaminiHochberg", () => {
  it("keeps only discoveries that survive many comparisons", () => {
    // a single p=0.04 is "significant" alone, but not among 10 tests
    expect(benjaminiHochberg([0.04, 0.5, 0.6, 0.7, 0.8, 0.9, 0.3, 0.2, 0.45, 0.55])).toEqual(new Array(10).fill(false));
    expect(benjaminiHochberg([0.001, 0.008, 0.039, 0.041, 0.042, 0.06, 0.074, 0.205, 0.212, 0.216], 0.05).filter(Boolean)).toHaveLength(2);
  });
});

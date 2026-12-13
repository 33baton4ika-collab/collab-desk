import { describe, expect, it } from "vitest";
import { weeklyCounts } from "@/lib/queries/dashboard";

describe("weeklyCounts", () => {
  const now = new Date("2026-12-12T10:00:00Z");
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000);
  it("buckets by 7-day windows ending now, oldest first, and ignores anything outside", () => {
    const r = weeklyCounts([daysAgo(0), daysAgo(6.9), daysAgo(7), daysAgo(55), daysAgo(56), daysAgo(-1)], now, 8);
    expect(r).toEqual([1, 0, 0, 0, 0, 0, 1, 2]);
  });
});

import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { getAnalytics, type Analytics } from "@/lib/analytics";
import { automationEffect, waveEstimate } from "@/lib/analytics/effect";
import { buildWeeklyReport, saveReport } from "@/lib/analytics/report";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-12T10:00:00Z");
let db: DB;
let ws: string;
let a: Analytics;

beforeAll(async () => {
  db = await createTestDb();
  const r = await createDemoSandbox(db, { now: NOW });
  if (!r.ok) throw new Error();
  ws = r.id;
  a = await getAnalytics(db, ws, { followupAfterDays: 5, maxFollowups: 2 }, NOW);
});

describe("analytics on the demo data rediscovers the hidden patterns", () => {
  it("analyses only letters whose follow-up cycle is over; fresh ones wait", () => {
    expect(a.overall.n + a.pending.n).toBe(170);
    expect(a.pending.n).toBeGreaterThan(0);
    expect(a.pending.days).toBe(15);
    expect(a.overall.low).toBeLessThan(a.overall.rate);
  });

  it("finds that micro-bloggers reply more and template B beats A, after the multiple-comparison correction", () => {
    const f = a.findings.map((x) => `${x.dimension}:${x.label}:${x.diff > 0 ? "+" : "-"}`);
    expect(f).toContain("Розмір аудиторії:10–50k:+");
    expect(f).toContain("Варіант шаблону:Шаблон B:+");
    expect(f).not.toContain("Варіант шаблону:Шаблон A:-"); // the same comparison is reported once
  });

  it("marks small slices as 'not enough data' instead of drawing conclusions", () => {
    const small = a.dims.flatMap((d) => d.rows).filter((r) => r.n < 20);
    expect(small.length).toBeGreaterThan(0);
    expect(small.every((r) => !r.enough)).toBe(true);
    expect(a.findings.every((f) => f.n >= 20)).toBe(true);
  });

  it("the score ranks unseen bloggers better than chance and explains itself", () => {
    expect(a.model.cvAuc).toBeGreaterThan(0.6);
    expect(a.ranked.length).toBeGreaterThan(0);
    const top = a.ranked[0];
    expect(top.probability).toBeGreaterThanOrEqual(a.ranked[a.ranked.length - 1].probability);
    expect(top.explanation.map((e) => e.feature).join(" ")).toMatch(/аудиторія|ніша/);
  });

  it("recommends a send slot only with enough data", () => {
    if (a.bestSlot) expect(a.bestSlot.n).toBeGreaterThanOrEqual(20);
  });
});

describe("weekly report and before/after", () => {
  it("builds a report with numbers, up to 3 insights and honest caveats", async () => {
    const r = await buildWeeklyReport(db, ws, a, NOW);
    expect(r.numbers.map((n) => n.label)).toEqual(["Надіслано листів", "Відповіли", "Домовились", "Вийшло інтеграцій"]);
    expect(r.insights.length).toBeGreaterThan(0);
    expect(r.insights.length).toBeLessThanOrEqual(3);
    expect(r.caveats.join(" ")).toContain("ще надходять");
    expect(await saveReport(db, ws, r)).toBeTruthy();
  });

  it("counts automated actions and estimates a wave", async () => {
    const e = await automationEffect(db, ws);
    expect(e.actions.find((x) => x.key === "autoStatus")!.n).toBeGreaterThan(100);
    expect(e.savedMinutes).toBeGreaterThan(e.humanMinutes);
    const w = waveEstimate(50);
    expect(w.manualMinutes).toBeGreaterThan(w.toolMinutes * 5);
  });
});

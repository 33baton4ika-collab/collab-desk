import { describe, expect, it } from "vitest";
import { bloggers, messages, workspaces } from "@/db/schema";
import { MALE_FIRST_NAMES, sizeBucket, surnameFor } from "@/lib/demo/content";
import { DEMO_SETTINGS, generateDemo } from "@/lib/demo/generate";
import { insertDemo } from "@/lib/demo/insert";
import { normalizeProfile } from "@/lib/import/normalize";
import { createTestDb } from "../helpers/db";

const NOW = new Date("2026-12-12T10:00:00Z");
const WS = "00000000-0000-4000-8000-000000000001";
const data = generateDemo({ now: NOW, workspaceId: WS });

/** Reply rate of first messages grouped by a key: shows the planted pattern is present in the outcome. */
function replyRate(key: (m: (typeof data.messages)[number], b: (typeof data.bloggers)[number]) => string | null) {
  const replied = new Set(data.history.filter((h) => h.toStatus === "replied").map((h) => h.bloggerId));
  const byB = new Map(data.bloggers.map((b) => [b.id!, b]));
  const acc: Record<string, { n: number; r: number }> = {};
  for (const m of data.messages) {
    if (m.status !== "sent" || m.kind !== "initial") continue;
    const b = byB.get(m.bloggerId)!;
    const k = key(m, b);
    if (k === null) continue;
    acc[k] ??= { n: 0, r: 0 };
    acc[k].n++;
    if (replied.has(b.id!)) acc[k].r++;
  }
  return Object.fromEntries(Object.entries(acc).map(([k, v]) => [k, { ...v, rate: v.r / v.n }]));
}

describe("demo generator", () => {
  it("gives male bloggers male surnames (Максим Прикладний, not Прикладна)", () => {
    const male = data.bloggers.filter((b) => MALE_FIRST_NAMES.has(b.name.split(" ")[0]));
    expect(male.length).toBeGreaterThan(20);
    for (const b of male) expect(b.name).not.toMatch(/(на|ва)$/u);
    expect(surnameFor("Максим", "Зразкова")).toBe("Зразковий");
    expect(surnameFor("Олена", "Зразкова")).toBe("Зразкова");
    expect(surnameFor("Тарас", "Вигаданенко")).toBe("Вигаданенко");
  });

  it("is deterministic for the same seed and date", () => {
    expect(JSON.stringify(generateDemo({ now: NOW, workspaceId: WS }))).toBe(JSON.stringify(data));
  });

  it("has the planned volume: 200 bloggers, ~3 months of history", () => {
    expect(data.bloggers).toHaveLength(200);
    const sent = data.messages.filter((m) => m.status === "sent");
    expect(sent.length).toBeGreaterThan(250);
    const oldest = Math.min(...sent.map((m) => m.sentAt!.getTime()));
    expect((NOW.getTime() - oldest) / 86_400_000).toBeGreaterThan(75);
  });

  it("is clearly synthetic and can never email a real person", () => {
    for (const b of data.bloggers) {
      expect(b.isSynthetic).toBe(true);
      expect(b.email).toMatch(/@example\.com$/);
      expect(b.handle).toMatch(/^demo_/);
    }
  });

  it("produces profile keys identical to what the importer would compute", () => {
    for (const b of data.bloggers.slice(0, 40)) {
      const r = normalizeProfile({ profileUrl: b.profileUrl });
      expect(r.ok && r.value.profileUrlNorm).toBe(b.profileUrlNorm);
      expect(r.ok && r.value.handleNorm).toBe(b.handleNorm);
    }
  });

  it("keeps every funnel consistent: history is chronological and ends in the blogger status", () => {
    for (const b of data.bloggers) {
      const h = data.history.filter((x) => x.bloggerId === b.id);
      expect(h[0].toStatus).toBe("new");
      for (let i = 1; i < h.length; i++) {
        expect(h[i].at!.getTime()).toBeGreaterThanOrEqual(h[i - 1].at!.getTime());
        expect(h[i].fromStatus).toBe(h[i - 1].toStatus);
      }
      expect(h[h.length - 1].toStatus).toBe(b.status);
      expect(h.every((x) => x.at! <= NOW)).toBe(true);
    }
  });

  it("fills the review queue with caught AI mistakes and the follow-up queue for today", () => {
    const review = data.messages.filter((m) => m.status === "needs_review");
    expect(review).toHaveLength(8);
    for (const m of review) expect(m.reviewReasons!.length).toBeGreaterThan(0);
    expect(review.some((m) => m.body.includes("{name_short}"))).toBe(true);
    expect(data.messages.filter((m) => m.status === "draft")).toHaveLength(10);
    expect(data.followups.length).toBeGreaterThanOrEqual(3);
    // every demo blogger has numbers: no "could not refresh" noise in the demo
    expect(data.stats.filter((s) => s.status === "failed")).toHaveLength(0);
    expect(new Set(data.stats.map((s) => s.bloggerId)).size).toBe(data.bloggers.length);
  });

  it("adds CRM notes only after a reply, without changing anything else", () => {
    const replied = new Set(data.history.filter((h) => h.toStatus === "replied").map((h) => h.bloggerId));
    expect(data.contacts.length).toBeGreaterThan(20);
    for (const c of data.contacts) expect(replied.has(c.bloggerId)).toBe(true);
  });

  it("stoplist phrases planted in a draft are actually in the demo stoplist", () => {
    const m = data.messages.find((x) => x.reviewReasons?.some((r) => r.check === "stoplist"))!;
    expect(DEMO_SETTINGS.stoplist.some((p) => m.body.toLowerCase().includes(p))).toBe(true);
  });

  describe("hidden patterns are visible in outcomes (what stage 5 analytics must find)", () => {
    const subs = new Map(data.stats.filter((s) => s.status === "ok").map((s) => [s.bloggerId, s.subscribers!]));

    it("micro-bloggers (10–50k) reply more often than 200k+", () => {
      const r = replyRate((_, b) => {
        const k = sizeBucket(subs.get(b.id!)!);
        return k === "micro" ? "micro" : k === "macro" || k === "mega" ? "big" : null;
      });
      expect(r.micro.rate).toBeGreaterThan(r.big.rate * 1.5);
    });

    it("template B beats template A", () => {
      const r = replyRate((m) => m.variant);
      expect(r.B.rate).toBeGreaterThan(r.A.rate);
    });

    it("Tue/Wed morning beats weekends", () => {
      const r = replyRate((m) =>
        (m.sendWeekday === 1 || m.sendWeekday === 2) && m.sendHour! >= 8 && m.sendHour! < 12 ? "tuewed_am" : m.sendWeekday! >= 5 ? "weekend" : null,
      );
      expect(r.tuewed_am.rate).toBeGreaterThan(r.weekend.rate);
    });
  });

  it("inserts into Postgres in one go", async () => {
    const db = await createTestDb();
    await db.insert(workspaces).values({ id: WS, kind: "seed", name: "Demo", settings: DEMO_SETTINGS });
    await insertDemo(db, data);
    expect(await db.$count(bloggers)).toBe(200);
    expect(await db.$count(messages)).toBe(data.messages.length);
  });
});

describe("demo is the same dataset on every day", () => {
  it("shifts by whole weeks: weekdays, outcomes and relative timing do not depend on the visit date", async () => {
    const { demoForNow, DEMO_ANCHOR } = await import("@/lib/demo/generate");
    const later = new Date(DEMO_ANCHOR.getTime() + 23 * 86_400_000 + 5 * 3_600_000); // 3 weeks + 2 days later
    const a = demoForNow(DEMO_ANCHOR, WS);
    const b = demoForNow(later, WS);
    const replied = (d: typeof a) => d.history.filter((h) => h.toStatus === "replied").map((h) => h.bloggerId);
    expect(replied(b)).toEqual(replied(a));
    expect(b.messages.map((m) => m.sendWeekday)).toEqual(a.messages.map((m) => m.sendWeekday));
    const shift = b.messages[0].createdAt!.getTime() - a.messages[0].createdAt!.getTime();
    expect(shift).toBe(21 * 86_400_000);
    expect(b.history.every((h) => h.at! <= later)).toBe(true);
    expect(b.followups[0].dueDate).toBe("2027-01-02");
  });
});

import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { bloggers, emailEvents, messages, statusHistory, workspaces } from "@/db/schema";
import type { AiProvider } from "@/lib/ai";
import { draftForChannel, markSentManually, nextKind } from "@/lib/messages/manual";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

// a realistic personal line (Gemini writes 120–200 characters); a too-short one would trip the length check
const ai: AiProvider = {
  usesAi: true, model: "fake",
  writePersonal: async () => "Ми звернули увагу на ваш профіль: подача спокійна й чесна, а аудиторія явно довіряє вашим рекомендаціям у цій ніші.",
  factCheck: async () => [],
};
const NOW = new Date("2026-12-12T10:00:00Z");
let db: DB;
let ws: typeof workspaces.$inferSelect;

beforeEach(async () => {
  db = await createTestDb();
  const r = await createDemoSandbox(db, { now: NOW });
  if (!r.ok) throw new Error();
  [ws] = await db.select().from(workspaces).where(eq(workspaces.id, r.id));
});

describe("nextKind", () => {
  it("first letter, then reminder 1, then reminder 2, then nothing", () => {
    expect(nextKind([])).toBe("initial");
    expect(nextKind(["initial"])).toBe("followup_1");
    expect(nextKind(["initial", "followup_1"])).toBe("followup_2");
    expect(nextKind(["initial", "followup_1", "followup_2"])).toBeNull();
  });
});

describe("draftForChannel", () => {
  it("a new blogger gets a first letter written on click; a second click reuses it", async () => {
    const [b] = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "new"))).limit(1);
    const a = await draftForChannel(db, ws, b.id, ai);
    expect(a).toMatchObject({ ok: true, generated: true, message: { kind: "initial", status: "draft" } });
    const again = await draftForChannel(db, ws, b.id, ai);
    expect(again).toMatchObject({ ok: true, generated: false });
    expect(again.ok && a.ok && again.message.id).toBe(a.ok && a.message.id);
  });

  it("a silent blogger after the first letter gets reminder 1", async () => {
    const [b] = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "sent"))).limit(1);
    const r = await draftForChannel(db, ws, b.id, ai, new Date(NOW.getTime() + 30 * 86_400_000));
    expect(r.ok && r.message.kind).toMatch(/followup_/);
  });

  it("does not hand out a reminder before the quiet period is over", async () => {
    const [b] = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "new"))).limit(1);
    const d = await draftForChannel(db, ws, b.id, ai, NOW);
    if (!d.ok) throw new Error(d.error);
    await markSentManually(db, ws, d.message.id, "email", NOW);
    const tooEarly = await draftForChannel(db, ws, b.id, ai, new Date(NOW.getTime() + 2 * 86_400_000));
    expect(tooEarly.ok).toBe(false);
    expect(!tooEarly.ok && tooEarly.error).toContain("Нагадування — з 17.12");
    const later = await draftForChannel(db, ws, b.id, ai, new Date(NOW.getTime() + 6 * 86_400_000));
    expect(later.ok && later.message.kind).toBe("followup_1");
  });

  it("refuses bloggers who already replied", async () => {
    const [b] = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "replied"))).limit(1);
    expect((await draftForChannel(db, ws, b.id, ai)).ok).toBe(false);
  });
});

describe("markSentManually", () => {
  it("ticking a clean draft approves and sends it in one step, moves the funnel and records the channel", async () => {
    const [b] = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "new"))).limit(1);
    const d = await draftForChannel(db, ws, b.id, ai);
    if (!d.ok) throw new Error(d.error);
    expect(await markSentManually(db, ws, d.message.id, "dm", NOW)).toEqual({ ok: true, already: false });
    const [m] = await db.select().from(messages).where(eq(messages.id, d.message.id));
    expect(m).toMatchObject({ status: "sent", delivered: false });
    expect(m.approvedAt).toEqual(NOW);
    const [ev] = await db.select().from(emailEvents).where(eq(emailEvents.messageId, m.id));
    expect(ev.payload).toEqual({ manual: "dm" });
    const [bl] = await db.select().from(bloggers).where(eq(bloggers.id, b.id));
    expect(bl.status).toBe("sent");
    const hist = await db.select().from(statusHistory).where(and(eq(statusHistory.bloggerId, b.id), eq(statusHistory.toStatus, "sent")));
    expect(hist[0].actor).toBe("user");
    // a double tick changes nothing
    expect(await markSentManually(db, ws, d.message.id, "dm", NOW)).toEqual({ ok: true, already: true });
  });

  it("a letter flagged by the checks cannot be ticked as sent", async () => {
    const [flagged] = await db.select().from(messages).where(and(eq(messages.workspaceId, ws.id), eq(messages.status, "needs_review"))).limit(1);
    const r = await markSentManually(db, ws, flagged.id, "email", NOW);
    expect(r.ok).toBe(false);
  });
});

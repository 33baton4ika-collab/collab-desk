import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB } from "@/db/client";
import { bloggers, messageChecks, messages, workspaces } from "@/db/schema";
import { AiError, type AiProvider, type BloggerFacts, type FactCheckClaim } from "@/lib/ai";
import { AI_LIMITS, generateDraft } from "@/lib/messages/generate";
import { approveAllPassed, approveMessage, editMessage, rejectMessage } from "@/lib/messages/review";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

class FakeAi implements AiProvider {
  readonly usesAi = true;
  readonly model = "fake-ai";
  constructor(
    private personal: string | Error = "Ваш матеріал чудово підходить нашому бренду.",
    private claims: FactCheckClaim[] | Error = [],
  ) {}
  async writePersonal(_f: BloggerFacts) {
    if (this.personal instanceof Error) throw this.personal;
    return this.personal;
  }
  async factCheck() {
    if (this.claims instanceof Error) throw this.claims;
    return this.claims;
  }
}

const NOW = new Date("2026-12-12T10:00:00Z");
let db: DB;
let ws: typeof workspaces.$inferSelect;
let newBlogger: typeof bloggers.$inferSelect;

beforeEach(async () => {
  db = await createTestDb();
  const r = await createDemoSandbox(db, { now: NOW });
  if (!r.ok) throw new Error("no sandbox");
  [ws] = await db.select().from(workspaces).where(eq(workspaces.id, r.id));
  [newBlogger] = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), eq(bloggers.status, "new"))).limit(1);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("generateDraft", () => {
  it("a clean AI message lands in the approval queue as a draft, blogger becomes message_ready", async () => {
    const r = await generateDraft(db, ws, newBlogger.id, new FakeAi(), { now: NOW, variant: "B" });
    expect(r).toMatchObject({ ok: true, status: "draft", usedAi: true, note: null });
    const [m] = await db.select().from(messages).where(eq(messages.id, (r as { messageId: string }).messageId));
    expect(m).toMatchObject({ variant: "B", kind: "initial", model: "fake-ai", status: "draft" });
    expect(m.body).toContain(newBlogger.name.split(" ")[0]);
    expect(await db.$count(messageChecks, eq(messageChecks.messageId, m.id))).toBe(6);
    const [b] = await db.select().from(bloggers).where(eq(bloggers.id, newBlogger.id));
    expect(b.status).toBe("message_ready");
  });

  it("an invented fact goes to manual review with the fact-checker's reason, and is logged", async () => {
    const ai = new FakeAi("Ваш ролик про Японію зібрав мільйон переглядів.", [
      { claim: "ролик про Японію", supported: false, reason: "у даних немає такого матеріалу" },
    ]);
    const r = await generateDraft(db, ws, newBlogger.id, ai, { now: NOW });
    expect(r).toMatchObject({ ok: true, status: "needs_review" });
    const [m] = await db.select().from(messages).where(eq(messages.id, (r as { messageId: string }).messageId));
    expect(m.reviewReasons).toEqual([{ check: "ai_factcheck", message: "ролик про Японію: у даних немає такого матеріалу" }]);
    const [log] = await db.select().from(messageChecks).where(and(eq(messageChecks.messageId, m.id), eq(messageChecks.check, "ai_factcheck")));
    expect(log.raw).toMatchObject({ model: "fake-ai" });
  });

  it("rule checks catch what the AI slipped in (stoplist, placeholders)", async () => {
    const r = await generateDraft(db, ws, newBlogger.id, new FakeAi("Гарантуємо 100% охоплення, {name_short}!"), { now: NOW });
    const [m] = await db.select().from(messages).where(eq(messages.id, (r as { messageId: string }).messageId));
    expect(m.reviewReasons.map((x) => x.check).sort()).toEqual(["placeholders", "stoplist"]);
  });

  it("when Gemini's free quota is used up, it falls back to no-AI and says so", async () => {
    const r = await generateDraft(db, ws, newBlogger.id, new FakeAi(new AiError("вичерпано безкоштовний ліміт Gemini", "rate_limited")), { now: NOW });
    expect(r).toMatchObject({ ok: true, usedAi: false, note: "Лист зібрано без ШІ: вичерпано безкоштовний ліміт Gemini." });
  });

  it("if the fact-check itself fails, a human must read the message", async () => {
    const r = await generateDraft(db, ws, newBlogger.id, new FakeAi(undefined, new AiError("timeout", "unavailable")), { now: NOW });
    expect(r).toMatchObject({ ok: true, status: "needs_review" });
  });

  it(`stops spending AI after ${AI_LIMITS.perWorkspacePerDay} messages per sandbox per day`, async () => {
    const ids = (await db.select({ id: bloggers.id }).from(bloggers).where(eq(bloggers.workspaceId, ws.id)).limit(AI_LIMITS.perWorkspacePerDay + 1)).map((x) => x.id);
    let last;
    for (const id of ids) last = await generateDraft(db, ws, id, new FakeAi(), { now: NOW, kind: "followup_1" });
    expect(last).toMatchObject({ ok: true, usedAi: false });
    expect((last as { note: string }).note).toContain("ліміт");
  });

  it("regenerating replaces the previous unsent draft instead of piling up", async () => {
    await generateDraft(db, ws, newBlogger.id, new FakeAi(), { now: NOW });
    await generateDraft(db, ws, newBlogger.id, new FakeAi(), { now: NOW });
    expect(await db.$count(messages, eq(messages.bloggerId, newBlogger.id))).toBe(1);
  });

  it("refuses bloggers without email and from another sandbox", async () => {
    await db.update(bloggers).set({ email: null }).where(eq(bloggers.id, newBlogger.id));
    expect(await generateDraft(db, ws, newBlogger.id, new FakeAi())).toEqual({ ok: false, error: "У блогера немає email: спершу додайте контакт" });
    const [other] = await db.insert(workspaces).values({ kind: "demo", name: "o" }).returning();
    expect(await generateDraft(db, other, newBlogger.id, new FakeAi())).toEqual({ ok: false, error: "Блогера не знайдено" });
  });
});

describe("review queue", () => {
  it("'approve all passed' never approves flagged messages", async () => {
    const before = await db.$count(messages, and(eq(messages.workspaceId, ws.id), eq(messages.status, "needs_review")));
    const r = await approveAllPassed(db, ws.id, NOW);
    expect(r).toEqual({ ok: true, count: 10 }); // the 10 clean demo drafts
    expect(await db.$count(messages, and(eq(messages.workspaceId, ws.id), eq(messages.status, "needs_review")))).toBe(before);
  });

  it("a human can approve a flagged message after reading it, but not a sent one", async () => {
    const [flagged] = await db.select().from(messages).where(and(eq(messages.workspaceId, ws.id), eq(messages.status, "needs_review"))).limit(1);
    expect(await approveMessage(db, ws.id, flagged.id, NOW)).toEqual({ ok: true });
    const [sent] = await db.select().from(messages).where(and(eq(messages.workspaceId, ws.id), eq(messages.status, "sent"))).limit(1);
    expect(await approveMessage(db, ws.id, sent.id, NOW)).toEqual({ ok: false, error: "Цей лист уже не можна схвалити" });
  });

  it("editing re-runs the checks: fixing the problem clears the flag", async () => {
    const [flagged] = await db.select().from(messages).where(and(eq(messages.workspaceId, ws.id), eq(messages.status, "needs_review"))).limit(1);
    const [b] = await db.select().from(bloggers).where(eq(bloggers.id, flagged.bloggerId));
    const fixed =
      `Вітаю, ${b.name.split(" ")[0]}! Мене звати Аня, я відповідаю за партнерства в нашому бренді. ` +
      "Пишу з пропозицією співпраці для вашого каналу: один матеріал у вашому форматі, фіксований гонорар і повна свобода подачі. " +
      "Ніша нам дуже близька, тож можу одразу надіслати бриф одним повідомленням. Зручно?";
    expect(await editMessage(db, ws, flagged.id, "Колаборація", fixed, NOW)).toEqual({ ok: true, status: "draft" });
    expect(await editMessage(db, ws, flagged.id, "Колаборація", `${fixed} {oops}`, NOW)).toEqual({ ok: true, status: "needs_review" });
  });

  it("rejecting the only draft returns the blogger to 'new'", async () => {
    const r = await generateDraft(db, ws, newBlogger.id, new FakeAi(), { now: NOW });
    await rejectMessage(db, ws.id, (r as { messageId: string }).messageId, NOW);
    const [b] = await db.select().from(bloggers).where(eq(bloggers.id, newBlogger.id));
    expect(b.status).toBe("new");
  });
});

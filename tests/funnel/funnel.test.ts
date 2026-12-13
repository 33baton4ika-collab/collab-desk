import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bloggers, followupTasks, messages, statusHistory, workspaces, type BloggerStatus } from "@/db/schema";
import { changeStatus, undoLastStatus } from "@/lib/funnel/change-status";
import { computeFunnel } from "@/lib/funnel/compute";
import { MANUAL_TRANSITIONS } from "@/lib/funnel/statuses";
import { createTestDb } from "../helpers/db";

const h = (bloggerId: string, ...path: BloggerStatus[]) => path.map((toStatus) => ({ bloggerId, toStatus }));

describe("computeFunnel", () => {
  const bl = [
    { id: "a", status: "new" as const },
    { id: "b", status: "sent" as const },
    { id: "c", status: "replied" as const }, // replied without a tracked open
    { id: "d", status: "declined" as const }, // declined after a reply
    { id: "e", status: "no_response" as const },
  ];
  const history = [
    ...h("a", "new"),
    ...h("b", "new", "message_ready", "sent"),
    ...h("c", "new", "message_ready", "sent", "replied"),
    ...h("d", "new", "message_ready", "sent", "opened", "replied", "declined"),
    ...h("e", "new", "message_ready", "sent", "opened", "no_response"),
  ];
  const f = computeFunnel(bl, history);
  const st = Object.fromEntries(f.stages.map((s) => [s.status, s]));

  it("counts reached stages from the furthest point in history", () => {
    expect(st.new.reached).toBe(5);
    expect(st.sent.reached).toBe(4);
    expect(st.opened.reached).toBe(3); // c counts: it replied
    expect(st.replied.reached).toBe(2); // d counts: it replied, then declined
    expect(st.agreed.reached).toBe(0);
  });

  it("computes conversion between neighbouring stages", () => {
    expect(st.new.conversion).toBeNull();
    expect(st.sent.conversion).toBeCloseTo(4 / 4);
    expect(st.replied.conversion).toBeCloseTo(2 / 3);
    expect(st.published.conversion).toBeNull(); // previous stage is empty
  });

  it("reports current counts and exits", () => {
    expect(st.sent.current).toBe(1);
    expect(f.exits).toEqual([
      { status: "declined", label: "Відмова", current: 1 },
      { status: "no_response", label: "Немає відповіді", current: 1 },
    ]);
  });

  it("ignores history of bloggers outside the list (e.g. deleted)", () => {
    expect(computeFunnel([], h("zzz", "new", "sent")).stages[0].reached).toBe(0);
  });
});

describe("MANUAL_TRANSITIONS", () => {
  it("never lets a person jump back to automatic stages", () => {
    for (const targets of Object.values(MANUAL_TRANSITIONS)) {
      for (const t of targets) expect(["new", "message_ready", "sent", "opened"]).not.toContain(t);
    }
  });
});

describe("changeStatus", () => {
  async function setup(status: BloggerStatus) {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    const [other] = await db.insert(workspaces).values({ kind: "demo", name: "Other" }).returning();
    const [b] = await db
      .insert(bloggers)
      .values({
        workspaceId: ws.id, name: "Оля", handle: "o", handleNorm: "o", platform: "telegram",
        profileUrl: "https://t.me/o", profileUrlNorm: "t.me/o", status,
      })
      .returning();
    await db.insert(followupTasks).values({ workspaceId: ws.id, bloggerId: b.id, step: 1, dueDate: "2026-12-12" });
    return { db, ws, other, b };
  }

  it("marks a reply in one step, logs history and cancels pending follow-ups", async () => {
    const { db, ws, b } = await setup("sent");
    expect(await changeStatus(db, ws.id, b.id, "replied")).toEqual({ ok: true });
    const [row] = await db.select().from(bloggers).where(eq(bloggers.id, b.id));
    expect(row.status).toBe("replied");
    expect(await db.select().from(statusHistory)).toMatchObject([{ fromStatus: "sent", toStatus: "replied", actor: "user" }]);
    expect((await db.select().from(followupTasks))[0].state).toBe("skipped");
  });

  it("rejects transitions that are not allowed by hand", async () => {
    const { db, ws, b } = await setup("new");
    const r = await changeStatus(db, ws.id, b.id, "published");
    expect(r).toEqual({ ok: false, error: "Не можна змінити статус «Новий» на «Інтеграція вийшла» вручну" });
  });

  it("does not let one sandbox touch another sandbox's blogger", async () => {
    const { db, other, b } = await setup("sent");
    expect(await changeStatus(db, other.id, b.id, "replied")).toEqual({ ok: false, error: "Блогера не знайдено" });
  });

  it("a reply before our letter went out withdraws the unsent letter; undo brings it back", async () => {
    const { db, ws, b } = await setup("message_ready");
    await db.insert(messages).values({
      workspaceId: ws.id, bloggerId: b.id, variant: "A", kind: "initial", subject: "s", body: "b", status: "needs_review",
      reviewReasons: [{ check: "stoplist", message: "x" }],
    });
    expect(await changeStatus(db, ws.id, b.id, "replied")).toEqual({ ok: true });
    expect((await db.select().from(messages))[0].status).toBe("rejected");
    expect(await undoLastStatus(db, ws.id, b.id)).toMatchObject({ ok: true, to: "message_ready" });
    expect((await db.select().from(messages))[0]).toMatchObject({ status: "needs_review", sendError: null });
  });

  it("is idempotent for a double click", async () => {
    const { db, ws, b } = await setup("replied");
    expect(await changeStatus(db, ws.id, b.id, "replied")).toEqual({ ok: true });
    expect(await db.select().from(statusHistory)).toHaveLength(0);
  });
});

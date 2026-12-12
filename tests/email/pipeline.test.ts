import { createHmac } from "node:crypto";
import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { DB } from "@/db/client";
import { bloggers, emailEvents, followupTasks, jobRuns, messages, statusHistory, workspaces } from "@/db/schema";
import { mayDeliverForReal, sendApproved, sendTestEmail, TEST_EMAIL_LIMITS } from "@/lib/email/send";
import { EmailError, type EmailSender } from "@/lib/email/sender";
import { applyResendEvent, verifySvixSignature } from "@/lib/email/webhook";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

class FakeResend implements EmailSender {
  readonly real = true;
  sent: string[] = [];
  constructor(private fail?: EmailError) {}
  async send(e: { to: string }) {
    if (this.fail) throw this.fail;
    this.sent.push(e.to);
    return { id: `re_${this.sent.length}` };
  }
}

const NOW = new Date("2026-12-12T10:00:00Z");
let db: DB;
let demo: typeof workspaces.$inferSelect;

beforeEach(async () => {
  db = await createTestDb();
  const r = await createDemoSandbox(db, { now: NOW });
  if (!r.ok) throw new Error();
  [demo] = await db.select().from(workspaces).where(eq(workspaces.id, r.id));
});

async function teamWithApproved(email = "blogger@real-mail.dev") {
  const [ws] = await db.insert(workspaces).values({ kind: "team", name: "T" }).returning();
  const [b] = await db
    .insert(bloggers)
    .values({ workspaceId: ws.id, name: "Олена", handle: "o", handleNorm: "o", platform: "telegram", profileUrl: "https://t.me/o", profileUrlNorm: "t.me/o", email, status: "message_ready" })
    .returning();
  const [m] = await db
    .insert(messages)
    .values({ workspaceId: ws.id, bloggerId: b.id, variant: "A", kind: "initial", subject: "S", body: "B", status: "approved", approvedAt: NOW })
    .returning();
  return { ws, b, m };
}

describe("who may receive a real email", () => {
  it("only team workspaces, real bloggers, real addresses", () => {
    expect(mayDeliverForReal({ kind: "team" }, { isSynthetic: false, email: "a@b.dev" })).toBe(true);
    expect(mayDeliverForReal({ kind: "demo" }, { isSynthetic: false, email: "a@b.dev" })).toBe(false);
    expect(mayDeliverForReal({ kind: "team" }, { isSynthetic: true, email: "a@b.dev" })).toBe(false);
    expect(mayDeliverForReal({ kind: "team" }, { isSynthetic: false, email: "a@mail.example.com" })).toBe(false);
  });
});

describe("sendApproved", () => {
  it("demo: simulates, never calls the real provider, and moves the funnel", async () => {
    await db.update(messages).set({ status: "approved", approvedAt: NOW }).where(and(eq(messages.workspaceId, demo.id), eq(messages.status, "draft")));
    const resend = new FakeResend();
    const r = await sendApproved(db, demo, { resend, now: NOW });
    expect(r).toMatchObject({ sent: 0, simulated: 10, failed: [] });
    expect(resend.sent).toEqual([]);
    const sentNow = await db.select().from(messages).where(and(eq(messages.workspaceId, demo.id), eq(messages.sentAt, NOW)));
    expect(sentNow.every((m) => m.status === "sent" && m.delivered === false && m.providerId!.startsWith("sim_"))).toBe(true);
    expect(sentNow[0].sendWeekday).toBe(5); // 12 Dec 2026 is a Saturday (0 = Monday)
  });

  it("team: sends for real once, records events and history; a second run sends nothing", async () => {
    const { ws, b, m } = await teamWithApproved();
    const resend = new FakeResend();
    expect(await sendApproved(db, ws, { resend, now: NOW })).toMatchObject({ sent: 1, simulated: 0 });
    expect(await sendApproved(db, ws, { resend, now: NOW })).toMatchObject({ sent: 0 });
    expect(resend.sent).toEqual(["blogger@real-mail.dev"]);
    const [row] = await db.select().from(messages).where(eq(messages.id, m.id));
    expect(row).toMatchObject({ status: "sent", providerId: "re_1", delivered: true });
    const [bl] = await db.select().from(bloggers).where(eq(bloggers.id, b.id));
    expect(bl.status).toBe("sent");
    expect(await db.$count(emailEvents, eq(emailEvents.messageId, m.id))).toBe(1);
  });

  it("team without a Resend key: nothing is simulated for real bloggers, letters wait", async () => {
    const { ws, m } = await teamWithApproved();
    const r = await sendApproved(db, ws, { resend: null, now: NOW });
    expect(r.skipped).toContain("Resend");
    expect((await db.select().from(messages).where(eq(messages.id, m.id)))[0].status).toBe("approved");
  });

  it("a provider error marks the message failed with a readable reason; it can be approved again", async () => {
    const { ws, m } = await teamWithApproved();
    const r = await sendApproved(db, ws, { resend: new FakeResend(new EmailError("Без власного домену…", "test_only_recipient")), now: NOW });
    expect(r.failed).toEqual([{ name: "Олена", error: "Без власного домену…" }]);
    const [row] = await db.select().from(messages).where(eq(messages.id, m.id));
    expect(row).toMatchObject({ status: "failed", sendError: "Без власного домену…", sentAt: null });
  });

  it("only approved messages can ever be sent", async () => {
    const before = await db.$count(messages, and(eq(messages.workspaceId, demo.id), eq(messages.status, "sent")));
    await sendApproved(db, demo, { resend: null, now: NOW }); // drafts and flagged ones exist, none approved
    expect(await db.$count(messages, and(eq(messages.workspaceId, demo.id), eq(messages.status, "sent")))).toBe(before);
  });
});

describe("test email", () => {
  it(`is limited to ${TEST_EMAIL_LIMITS.perWorkspacePerDay} per sandbox per day and validates the address`, async () => {
    const resend = new FakeResend();
    expect(await sendTestEmail(db, demo, "not an email", { resend, now: NOW })).toMatchObject({ ok: false });
    for (let i = 0; i < TEST_EMAIL_LIMITS.perWorkspacePerDay; i++) expect(await sendTestEmail(db, demo, "me@real.dev", { resend, now: NOW })).toEqual({ ok: true });
    expect(await sendTestEmail(db, demo, "me@real.dev", { resend, now: NOW })).toMatchObject({ ok: false });
    expect(resend.sent).toHaveLength(3);
    const runs = await db.select().from(jobRuns).where(eq(jobRuns.job, "test_email"));
    expect(JSON.stringify(runs)).not.toContain("me@real.dev"); // only the domain is logged
  });

  it("explains the resend.dev restriction instead of failing silently", async () => {
    const r = await sendTestEmail(db, demo, "friend@real.dev", { resend: new FakeResend(new EmailError("Без власного домену Resend надсилає лише на адресу власника акаунта.", "test_only_recipient")), now: NOW });
    expect(r).toEqual({ ok: false, error: "Без власного домену Resend надсилає лише на адресу власника акаунта." });
  });
});

describe("Resend webhook", () => {
  const secret = `whsec_${Buffer.from("super-secret-key").toString("base64")}`;
  const sign = (id: string, ts: number, body: string) =>
    `v1,${createHmac("sha256", Buffer.from("super-secret-key")).update(`${id}.${ts}.${body}`).digest("base64")}`;

  it("accepts a valid signature among several and rejects tampering and replays", () => {
    const ts = Math.floor(NOW.getTime() / 1000);
    const body = '{"type":"email.opened"}';
    const good = `v1,AAAA ${sign("msg_1", ts, body)}`;
    expect(verifySvixSignature(secret, { id: "msg_1", timestamp: String(ts), signature: good }, body, NOW.getTime())).toBe(true);
    expect(verifySvixSignature(secret, { id: "msg_1", timestamp: String(ts), signature: good }, body + " ", NOW.getTime())).toBe(false);
    expect(verifySvixSignature(secret, { id: "msg_1", timestamp: String(ts - 3600), signature: sign("msg_1", ts - 3600, body) }, body, NOW.getTime())).toBe(false);
    expect(verifySvixSignature(secret, { id: null, timestamp: String(ts), signature: good }, body, NOW.getTime())).toBe(false);
  });

  it("an open moves sent → opened once, retries are ignored, unknown emails are ignored", async () => {
    const { ws, b, m } = await teamWithApproved();
    await sendApproved(db, ws, { resend: new FakeResend(), now: NOW });
    const ev = { type: "email.opened", created_at: "2026-12-12T11:00:00Z", data: { email_id: "re_1" } };
    expect(await applyResendEvent(db, "svix_1", ev)).toBe("applied");
    expect(await applyResendEvent(db, "svix_1", ev)).toBe("duplicate");
    expect(await applyResendEvent(db, "svix_2", { ...ev, data: { email_id: "unknown" } })).toBe("ignored");
    const [bl] = await db.select().from(bloggers).where(eq(bloggers.id, b.id));
    expect(bl.status).toBe("opened");
    expect((await db.select().from(messages).where(eq(messages.id, m.id)))[0].openedAt).toEqual(new Date("2026-12-12T11:00:00Z"));
    expect(await db.$count(statusHistory, and(eq(statusHistory.bloggerId, b.id), eq(statusHistory.toStatus, "opened")))).toBe(1);
  });

  it("a bounce marks the message failed with a reason", async () => {
    const { ws, m } = await teamWithApproved();
    await sendApproved(db, ws, { resend: new FakeResend(), now: NOW });
    await applyResendEvent(db, "svix_b", { type: "email.bounced", data: { email_id: "re_1" } });
    expect((await db.select().from(messages).where(eq(messages.id, m.id)))[0]).toMatchObject({ status: "failed", sendError: expect.stringContaining("bounce") });
  });

  it("sending a follow-up closes its task", async () => {
    const { ws, b } = await teamWithApproved();
    await db.insert(followupTasks).values({ workspaceId: ws.id, bloggerId: b.id, step: 1, dueDate: "2026-12-12", state: "drafted" });
    await db.insert(messages).values({ workspaceId: ws.id, bloggerId: b.id, variant: "A", kind: "followup_1", subject: "S", body: "B", status: "approved" });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await sendApproved(db, ws, { resend: new FakeResend(), now: NOW });
    expect((await db.select().from(followupTasks).where(eq(followupTasks.bloggerId, b.id)))[0].state).toBe("done");
  });
});

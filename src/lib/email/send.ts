import { and, count, desc, eq, gte, inArray } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db/client";
import { bloggers, emailEvents, followupTasks, jobRuns, messages, statusHistory, type WorkspaceSettings } from "@/db/schema";
import { zonedParts } from "@/lib/time";
import { EmailError, SimulatedSender, type EmailSender } from "./sender";

type Ws = { id: string; kind: "seed" | "demo" | "team"; settings: WorkspaceSettings };

const FAKE_DOMAIN = /@(?:[\w-]+\.)*example\.(?:com|org|net)$/i;

/**
 * A message may go to a real inbox only from a team workspace, to a real (non-synthetic) blogger,
 * with a real-looking address. Everything else is simulated. This is the hard guarantee
 * that the public demo never emails anyone.
 */
export function mayDeliverForReal(ws: Pick<Ws, "kind">, b: { isSynthetic: boolean; email: string | null }) {
  return ws.kind === "team" && !b.isSynthetic && !!b.email && !FAKE_DOMAIN.test(b.email);
}

/**
 * Book-keeping after a letter left (by the provider, by simulation, or by a person in a DM):
 * send time for analytics, delivery events, funnel move for a first letter, follow-up task closed.
 */
export async function recordSent(
  db: DB,
  ws: Pick<Ws, "settings">,
  m: { id: string; kind: "initial" | "followup_1" | "followup_2" },
  b: { id: string; status: string },
  o: { providerId: string; real: boolean; now: Date; payload: Record<string, unknown>; delivered?: boolean; actor?: "system" | "user" },
) {
  const zp = zonedParts(o.now, ws.settings.timezone);
  await db.transaction(async (tx) => {
    await tx
      .update(messages)
      .set({ providerId: o.providerId, delivered: o.real, sendWeekday: zp.weekday, sendHour: zp.hour, sendError: null })
      .where(eq(messages.id, m.id));
    const addDelivered = o.delivered ?? !o.real;
    await tx.insert(emailEvents).values([
      { messageId: m.id, providerEventId: `${o.providerId}_local_sent`, type: "sent", at: o.now, payload: o.payload },
      ...(addDelivered ? [{ messageId: m.id, providerEventId: `${o.providerId}_local_delivered`, type: "delivered" as const, at: o.now, payload: o.payload }] : []),
    ]);
    if (m.kind === "initial" && b.status === "message_ready") {
      await tx.update(bloggers).set({ status: "sent", updatedAt: o.now }).where(eq(bloggers.id, b.id));
      await tx.insert(statusHistory).values({ bloggerId: b.id, fromStatus: "message_ready", toStatus: "sent", actor: o.actor ?? "system", at: o.now });
    }
    const step = STEP[m.kind];
    if (step) await tx.update(followupTasks).set({ state: "done" }).where(and(eq(followupTasks.bloggerId, b.id), eq(followupTasks.step, step)));
  });
}

export type SendSummary = { sent: number; simulated: number; failed: { name: string; error: string }[]; skipped: string | null };

const STEP: Record<string, number | undefined> = { followup_1: 1, followup_2: 2 };

/** Send every approved message of the workspace (up to `limit`). Nothing unapproved can be sent. */
export async function sendApproved(
  db: DB,
  ws: Ws,
  opts: { resend: EmailSender | null; now?: Date; limit?: number; ids?: string[] },
): Promise<SendSummary> {
  const now = opts.now ?? new Date();
  const summary: SendSummary = { sent: 0, simulated: 0, failed: [], skipped: null };
  const rows = await db
    .select({ m: messages, b: bloggers })
    .from(messages)
    .innerJoin(bloggers, eq(messages.bloggerId, bloggers.id))
    .where(and(eq(messages.workspaceId, ws.id), eq(messages.status, "approved"), ...(opts.ids?.length ? [inArray(messages.id, opts.ids)] : [])))
    .orderBy(messages.approvedAt)
    .limit(opts.limit ?? 20);

  const simulated = new SimulatedSender();
  for (const { m, b } of rows) {
    const real = mayDeliverForReal(ws, b);
    const sender = real ? opts.resend : simulated;
    if (!sender) {
      summary.skipped = "Відправку справжнім блогерам не налаштовано (немає ключа Resend). Схвалені листи чекають.";
      continue;
    }
    // claim the message: a second click or a parallel request finds it already taken
    const [claimed] = await db
      .update(messages)
      .set({ status: "sent", sentAt: now })
      .where(and(eq(messages.id, m.id), eq(messages.status, "approved")))
      .returning({ id: messages.id });
    if (!claimed) continue;

    try {
      const { id: providerId } = await sender.send({
        to: b.email!,
        subject: m.subject,
        text: m.body,
        idempotencyKey: `msg-${m.id}`,
        tags: { kind: m.kind, variant: m.variant },
      });
      await recordSent(db, ws, { id: m.id, kind: m.kind }, { id: b.id, status: b.status }, {
        providerId, real: sender.real, now, payload: { simulated: !sender.real },
      });
      if (sender.real) summary.sent++;
      else summary.simulated++;
    } catch (e) {
      const error = e instanceof EmailError ? e.message : "невідома помилка відправки";
      if (!(e instanceof EmailError)) console.error("[send] unexpected", e);
      await db.update(messages).set({ status: "failed", sentAt: null, sendError: error }).where(eq(messages.id, m.id));
      summary.failed.push({ name: b.name, error });
      if (e instanceof EmailError && (e.kind === "quota" || e.kind === "config")) break; // no point trying the rest
    }
  }
  return summary;
}

export const TEST_EMAIL_LIMITS = { perWorkspacePerDay: 3, globalPerDay: 30 };
const emailSchema = z.email();

/** "Send me a test email": the visitor's own address, a real email, with strict limits. */
export async function sendTestEmail(
  db: DB,
  ws: Ws,
  to: string,
  opts: { resend: EmailSender | null; now?: Date },
): Promise<{ ok: true } | { ok: false; error: string }> {
  const now = opts.now ?? new Date();
  const addr = to.trim().toLowerCase();
  if (!emailSchema.safeParse(addr).success) return { ok: false, error: "Вкажіть коректний email." };
  if (!opts.resend) return { ok: false, error: "Відправку листів ще не налаштовано на цьому сайті." };

  const since = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const today = and(eq(jobRuns.job, "test_email"), gte(jobRuns.startedAt, since), eq(jobRuns.ok, true));
  const [[mine], [all]] = await Promise.all([
    db.select({ n: count() }).from(jobRuns).where(and(today, eq(jobRuns.workspaceId, ws.id))),
    db.select({ n: count() }).from(jobRuns).where(today),
  ]);
  if (mine.n >= TEST_EMAIL_LIMITS.perWorkspacePerDay) return { ok: false, error: `Ліміт: ${TEST_EMAIL_LIMITS.perWorkspacePerDay} тестові листи на день.` };
  if (all.n >= TEST_EMAIL_LIMITS.globalPerDay) return { ok: false, error: "Денний ліміт тестових листів для всього демо вичерпано. Спробуйте завтра." };

  const [sample] = await db
    .select({ subject: messages.subject, body: messages.body })
    .from(messages)
    .where(and(eq(messages.workspaceId, ws.id), inArray(messages.status, ["approved", "draft", "sent"])))
    .orderBy(desc(messages.createdAt))
    .limit(1);
  const subject = `[Тест Collab Desk] ${sample?.subject ?? "Приклад листа блогеру"}`;
  const text =
    `${sample?.body ?? "Тут був би персоналізований лист блогеру."}\n\n---\n` +
    "Це тестовий лист із демо Collab Desk. Ви отримали його, бо самі вказали цю адресу. Блогерам із демо нічого не надсилається.";

  const [run] = await db.insert(jobRuns).values({ job: "test_email", workspaceId: ws.id, startedAt: now }).returning({ id: jobRuns.id });
  try {
    await opts.resend.send({ to: addr, subject, text, idempotencyKey: `test-${run.id}` });
    await db.update(jobRuns).set({ ok: true, finishedAt: new Date(), stats: { domain: addr.split("@")[1] } }).where(eq(jobRuns.id, run.id));
    return { ok: true };
  } catch (e) {
    const error = e instanceof EmailError ? e.message : "Не вдалося надіслати лист.";
    await db.update(jobRuns).set({ ok: false, finishedAt: new Date(), error }).where(eq(jobRuns.id, run.id));
    return { ok: false, error };
  }
}

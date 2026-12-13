import { randomUUID } from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, messages, type WorkspaceSettings } from "@/db/schema";
import type { AiProvider } from "@/lib/ai";
import { recordSent } from "@/lib/email/send";
import type { ChannelKey } from "./channels";
import { daysBetween } from "@/lib/followup/rules";
import { DEFAULT_TZ, addDays, isoDay } from "@/lib/time";
import { generateDraft } from "./generate";

type Ws = { id: string; kind: "seed" | "demo" | "team"; settings: WorkspaceSettings };
type Kind = "initial" | "followup_1" | "followup_2";

export type ChannelDraft =
  | { ok: true; message: { id: string; subject: string; body: string; status: string; reasons: { check: string; message: string }[]; kind: Kind }; generated: boolean; note: string | null }
  | { ok: false; error: string };

/** Which letter is next for this blogger: the first one, then reminder 1, then reminder 2. */
export function nextKind(sentKinds: Kind[]): Kind | null {
  if (!sentKinds.includes("initial")) return "initial";
  if (!sentKinds.includes("followup_1")) return "followup_1";
  if (!sentKinds.includes("followup_2")) return "followup_2";
  return null;
}

const UNSENT = ["draft", "needs_review", "approved", "failed"] as const;
const STOPPED = new Set(["replied", "agreed", "published", "declined", "no_response"]);

/**
 * "Click a channel → get the text": reuse the pending letter for this blogger, or write the next one
 * (AI + checks). A flagged letter comes back with its reasons and is NOT handed out for sending.
 */
export async function draftForChannel(db: DB, ws: Ws, bloggerId: string, provider: AiProvider, now = new Date()): Promise<ChannelDraft> {
  const [b] = await db.select().from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, ws.id))).limit(1);
  if (!b) return { ok: false, error: "Блогера не знайдено" };
  if (STOPPED.has(b.status)) return { ok: false, error: "Блогер уже відповів або розмову закрито: писати за шаблоном не треба." };

  const mine = await db
    .select({ id: messages.id, subject: messages.subject, body: messages.body, status: messages.status, reasons: messages.reviewReasons, kind: messages.kind, sentAt: messages.sentAt })
    .from(messages)
    .where(eq(messages.bloggerId, b.id))
    .orderBy(desc(messages.createdAt));
  const pending = mine.find((m) => (UNSENT as readonly string[]).includes(m.status));
  if (pending) {
    const { sentAt: _s, ...message } = pending;
    return { ok: true, message, generated: false, note: null };
  }

  const sent = mine.filter((m) => m.status === "sent");
  const kind = nextKind(sent.map((m) => m.kind));
  if (!kind) return { ok: false, error: "Обидва нагадування вже надіслано: далі блогер переходить у «Немає відповіді»." };
  // a reminder only after N quiet days since the last touch, same rule as the daily follow-up queue
  if (kind !== "initial") {
    const tz = ws.settings.timezone ?? DEFAULT_TZ;
    const last = sent.reduce<Date | null>((a, m) => (m.sentAt && (!a || m.sentAt > a) ? m.sentAt : a), null);
    if (last && daysBetween(last, now, tz) < ws.settings.followupAfterDays) {
      const from = isoDay(addDays(last, ws.settings.followupAfterDays), tz).split("-").reverse().slice(0, 2).join(".");
      return { ok: false, error: `Лист уже надіслано. Нагадування — з ${from}, якщо не буде відповіді.` };
    }
  }
  const g = await generateDraft(db, ws, b.id, provider, { kind, now });
  if (!g.ok) return g;
  const [m] = await db
    .select({ id: messages.id, subject: messages.subject, body: messages.body, status: messages.status, reasons: messages.reviewReasons, kind: messages.kind })
    .from(messages)
    .where(eq(messages.id, g.messageId));
  return { ok: true, message: m, generated: true, note: g.note };
}

/**
 * A person sent the text themselves (email app, Telegram, Instagram…) and ticked ✓.
 * Ticking is the human approval: a clean draft becomes approved + sent in one step.
 * A letter with unresolved check failures cannot be ticked.
 */
export async function markSentManually(db: DB, ws: Ws, messageId: string, channel: ChannelKey, now = new Date()) {
  const [m] = await db
    .select({ id: messages.id, kind: messages.kind, status: messages.status, bloggerId: messages.bloggerId })
    .from(messages)
    .where(and(eq(messages.id, messageId), eq(messages.workspaceId, ws.id)))
    .limit(1);
  if (!m) return { ok: false as const, error: "Лист не знайдено" };
  if (m.status === "sent") return { ok: true as const, already: true };
  if (m.status === "needs_review") return { ok: false as const, error: "У листа є зауваження перевірок: спершу виправте або схваліть його в черзі." };
  const [claimed] = await db
    .update(messages)
    .set({ status: "sent", sentAt: now, approvedAt: now })
    .where(and(eq(messages.id, m.id), inArray(messages.status, ["draft", "approved", "failed"])))
    .returning({ id: messages.id });
  if (!claimed) return { ok: true as const, already: true };
  const [b] = await db.select({ id: bloggers.id, status: bloggers.status }).from(bloggers).where(eq(bloggers.id, m.bloggerId));
  await recordSent(db, ws, { id: m.id, kind: m.kind }, b, {
    providerId: `manual_${channel}_${randomUUID()}`, real: false, delivered: false, actor: "user", now, payload: { manual: channel },
  });
  return { ok: true as const, already: false };
}

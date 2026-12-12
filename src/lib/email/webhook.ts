import { createHmac, timingSafeEqual } from "node:crypto";
import { and, eq, isNull } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, emailEvents, messages, statusHistory } from "@/db/schema";

/** 5 minutes, as in the Svix reference implementation. */
export const SIGNATURE_TOLERANCE_SEC = 5 * 60;

/**
 * Verify a Resend (Svix) webhook: HMAC-SHA256 over `${id}.${timestamp}.${rawBody}`
 * with the base64 key after "whsec_". The header may hold several "v1,<sig>" values.
 */
export function verifySvixSignature(
  secret: string,
  h: { id: string | null; timestamp: string | null; signature: string | null },
  rawBody: string,
  now = Date.now(),
): boolean {
  if (!secret || !h.id || !h.timestamp || !h.signature) return false;
  const ts = Number(h.timestamp);
  if (!Number.isFinite(ts) || Math.abs(now / 1000 - ts) > SIGNATURE_TOLERANCE_SEC) return false; // replay protection
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${h.id}.${h.timestamp}.${rawBody}`).digest();
  return h.signature.split(" ").some((part) => {
    const [version, sig] = part.split(",");
    if (version !== "v1" || !sig) return false;
    const got = Buffer.from(sig, "base64");
    return got.length === expected.length && timingSafeEqual(got, expected);
  });
}

type ResendEvent = { type?: string; created_at?: string; data?: { email_id?: string } };

const TYPE_MAP = {
  "email.sent": "sent",
  "email.delivered": "delivered",
  "email.opened": "opened",
  "email.clicked": "clicked",
  "email.bounced": "bounced",
  "email.complained": "complained",
} as const;

export type WebhookOutcome = "applied" | "duplicate" | "ignored";

/** Apply one webhook event. Idempotent: Svix retries keep the same svix-id. */
export async function applyResendEvent(db: DB, svixId: string, event: ResendEvent): Promise<WebhookOutcome> {
  const type = TYPE_MAP[event.type as keyof typeof TYPE_MAP];
  const emailId = event.data?.email_id;
  if (!type || !emailId) return "ignored";

  const [m] = await db.select().from(messages).where(eq(messages.providerId, emailId)).limit(1);
  if (!m) return "ignored"; // e.g. a demo test email: not a tracked message

  const at = event.created_at ? new Date(event.created_at) : new Date();
  return db.transaction(async (tx) => {
    const inserted = await tx
      .insert(emailEvents)
      .values({ messageId: m.id, providerEventId: svixId, type, at, payload: event })
      .onConflictDoNothing()
      .returning({ id: emailEvents.id });
    if (!inserted.length) return "duplicate";

    if (type === "opened" || type === "clicked") {
      await tx.update(messages).set({ openedAt: at }).where(and(eq(messages.id, m.id), isNull(messages.openedAt)));
      if (type === "clicked") await tx.update(messages).set({ clickedAt: at }).where(and(eq(messages.id, m.id), isNull(messages.clickedAt)));
      const [b] = await tx.select({ status: bloggers.status }).from(bloggers).where(eq(bloggers.id, m.bloggerId));
      if (b?.status === "sent") {
        await tx.update(bloggers).set({ status: "opened", updatedAt: at }).where(eq(bloggers.id, m.bloggerId));
        await tx.insert(statusHistory).values({ bloggerId: m.bloggerId, fromStatus: "sent", toStatus: "opened", actor: "webhook", at });
      }
    }
    if (type === "bounced" || type === "complained") {
      const reason = type === "bounced" ? "лист не доставлено (bounce): перевірте адресу" : "одержувач позначив лист як спам";
      await tx.update(messages).set({ status: "failed", sendError: reason }).where(eq(messages.id, m.id));
    }
    return "applied";
  });
}

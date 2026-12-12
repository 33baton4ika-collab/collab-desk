import { randomUUID } from "node:crypto";

export type OutgoingEmail = {
  to: string;
  subject: string;
  text: string;
  /** Same key → Resend sends at most once within 24 h (protects against double clicks and retries). */
  idempotencyKey: string;
  tags?: Record<string, string>;
};

export class EmailError extends Error {
  constructor(
    message: string,
    readonly kind: "test_only_recipient" | "rate_limited" | "quota" | "config" | "invalid" | "unavailable",
  ) {
    super(message);
  }
}

export interface EmailSender {
  /** true when the email really leaves the system */
  readonly real: boolean;
  send(email: OutgoingEmail): Promise<{ id: string }>;
}

type Fetch = typeof fetch;

/** Resend REST API. Without an own domain only the account owner's address can receive. */
export class ResendSender implements EmailSender {
  readonly real = true;
  constructor(
    private readonly apiKey: string,
    private readonly from: string,
    private readonly fetchImpl: Fetch = fetch,
  ) {}

  async send(e: OutgoingEmail): Promise<{ id: string }> {
    let res: Response;
    try {
      res = await this.fetchImpl("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          authorization: `Bearer ${this.apiKey}`,
          "content-type": "application/json",
          "idempotency-key": e.idempotencyKey.slice(0, 256),
        },
        body: JSON.stringify({
          from: this.from,
          to: [e.to],
          subject: e.subject,
          text: e.text,
          tags: Object.entries(e.tags ?? {}).map(([name, value]) => ({ name, value: value.replace(/[^\w-]/g, "_").slice(0, 256) })),
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch (err) {
      throw new EmailError(`Resend недоступний: ${(err as Error).message}`, "unavailable");
    }
    const data = (await res.json().catch(() => ({}))) as { id?: string; name?: string; message?: string };
    if (res.ok && data.id) return { id: data.id };

    const msg = data.message ?? `HTTP ${res.status}`;
    if (res.status === 403 && /testing emails|your own email/i.test(msg)) {
      throw new EmailError(
        "Без власного домену Resend надсилає лише на адресу власника акаунта. Щоб писати іншим, треба підтвердити домен.",
        "test_only_recipient",
      );
    }
    if (res.status === 429) {
      const quota = /quota/.test(data.name ?? "");
      throw new EmailError(quota ? "вичерпано безкоштовний ліміт Resend (100 листів на день)" : "забагато запитів до Resend, спробуйте за хвилину", quota ? "quota" : "rate_limited");
    }
    if (res.status === 401 || res.status === 403) throw new EmailError(`Resend відхилив ключ: ${msg}`, "config");
    if (res.status === 400 || res.status === 422) throw new EmailError(`Resend відхилив лист: ${msg}`, "invalid");
    throw new EmailError(`Resend відповів помилкою ${res.status}: ${msg}`, "unavailable");
  }
}

/** Demo and synthetic bloggers: nothing leaves the system, the send is only recorded. */
export class SimulatedSender implements EmailSender {
  readonly real = false;
  async send(): Promise<{ id: string }> {
    return { id: `sim_${randomUUID()}` };
  }
}

export function resendFromEnv(env: Record<string, string | undefined> = process.env): ResendSender | null {
  if (!env.RESEND_API_KEY) return null;
  return new ResendSender(env.RESEND_API_KEY, env.RESEND_FROM || "Collab Desk <onboarding@resend.dev>");
}

/** Minimal Telegram Bot API client (HTTPS, no library). */

export type InlineButton = { text: string; url: string };
export type OutgoingMessage = { chatId: string; text: string; buttons?: InlineButton[] };

export interface TelegramClient {
  send(m: OutgoingMessage): Promise<void>;
}

export class TelegramError extends Error {
  constructor(
    message: string,
    /** "blocked": the user blocked the bot or deleted the chat; stop writing to it */
    readonly kind: "blocked" | "rate_limited" | "config" | "unavailable",
  ) {
    super(message);
  }
}

/** Escape text for parse_mode=HTML. */
export function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export class BotApi implements TelegramClient {
  constructor(
    private readonly token: string,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async call<T = unknown>(method: string, body: object): Promise<T> {
    let res: Response;
    try {
      res = await this.fetchImpl(`https://api.telegram.org/bot${this.token}/${method}`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10_000),
      });
    } catch (e) {
      throw new TelegramError(`Telegram недоступний: ${(e as Error).message}`, "unavailable");
    }
    const data = (await res.json().catch(() => ({}))) as { ok?: boolean; result?: T; description?: string };
    if (data.ok) return data.result as T;
    const why = data.description ?? `HTTP ${res.status}`;
    if (res.status === 403) throw new TelegramError(why, "blocked");
    if (res.status === 429) throw new TelegramError(why, "rate_limited");
    if (res.status === 401 || res.status === 404) throw new TelegramError("неправильний токен бота", "config");
    throw new TelegramError(why, "unavailable");
  }

  async send(m: OutgoingMessage): Promise<void> {
    await this.call("sendMessage", {
      chat_id: m.chatId,
      text: m.text,
      parse_mode: "HTML",
      link_preview_options: { is_disabled: true },
      ...(m.buttons?.length ? { reply_markup: { inline_keyboard: m.buttons.map((b) => [b]) } } : {}),
    });
  }
}

export function botFromEnv(env: Record<string, string | undefined> = process.env): BotApi | null {
  return env.TELEGRAM_BOT_TOKEN ? new BotApi(env.TELEGRAM_BOT_TOKEN) : null;
}

export function appUrl(env: Record<string, string | undefined> = process.env): string {
  return (env.APP_URL || "https://collab-desk-zeta.vercel.app").replace(/\/$/, "");
}

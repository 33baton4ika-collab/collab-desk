import { afterEach, describe, expect, it, vi } from "vitest";

describe("Telegram webhook route", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("rejects requests without the secret header, before touching the database", async () => {
    vi.stubEnv("TELEGRAM_WEBHOOK_SECRET", "s3cret");
    vi.stubEnv("TELEGRAM_BOT_TOKEN", "T");
    const { POST } = await import("@/app/api/webhooks/telegram/route");
    const req = (h: Record<string, string>) =>
      new Request("https://x/api/webhooks/telegram", { method: "POST", headers: h, body: "{}" }) as unknown as Parameters<typeof POST>[0];
    expect((await POST(req({}))).status).toBe(401);
    expect((await POST(req({ "x-telegram-bot-api-secret-token": "wrong" }))).status).toBe(401);
  });
});

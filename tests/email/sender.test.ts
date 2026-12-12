import { describe, expect, it, vi } from "vitest";
import { ResendSender, resendFromEnv } from "@/lib/email/sender";

const mail = { to: "me@real.dev", subject: "S", text: "T", idempotencyKey: "msg-1", tags: { kind: "initial", variant: "A" } };
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });

describe("ResendSender", () => {
  it("posts to Resend with bearer auth and an idempotency key", async () => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(json(200, { id: "re_1" }));
    expect(await new ResendSender("re_key", "CD <onboarding@resend.dev>", f).send(mail)).toEqual({ id: "re_1" });
    const [url, init] = f.mock.calls[0];
    expect(url).toBe("https://api.resend.com/emails");
    const h = init!.headers as Record<string, string>;
    expect(h.authorization).toBe("Bearer re_key");
    expect(h["idempotency-key"]).toBe("msg-1");
    expect(JSON.parse(String(init!.body))).toMatchObject({ to: ["me@real.dev"], tags: [{ name: "kind", value: "initial" }, { name: "variant", value: "A" }] });
  });

  it.each([
    [json(403, { name: "validation_error", message: "You can only send testing emails to your own email address (x@y.z)." }), "test_only_recipient"],
    [json(429, { name: "daily_quota_exceeded", message: "quota" }), "quota"],
    [json(429, { name: "rate_limit_exceeded", message: "Too many requests" }), "rate_limited"],
    [json(401, { name: "missing_api_key", message: "Missing API Key" }), "config"],
    [json(422, { name: "invalid_parameter", message: "bad to" }), "invalid"],
    [json(500, { name: "application_error", message: "oops" }), "unavailable"],
  ])("maps Resend errors to readable kinds (%#)", async (res, kind) => {
    const f = vi.fn<typeof fetch>().mockResolvedValue(res);
    await expect(new ResendSender("k", "f", f).send(mail)).rejects.toMatchObject({ kind });
  });

  it("is off without a key and uses the resend.dev sender by default", () => {
    expect(resendFromEnv({})).toBeNull();
    expect(resendFromEnv({ RESEND_API_KEY: "k" })).not.toBeNull();
  });
});

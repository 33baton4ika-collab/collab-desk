import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { applyResendEvent, verifySvixSignature } from "@/lib/email/webhook";

/** Resend delivery events. Unsigned or stale requests are rejected; processing errors return 500 so Resend retries. */
export async function POST(req: NextRequest) {
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "webhook not configured" }, { status: 503 });

  const raw = await req.text(); // the raw body: re-serialising JSON would break the signature
  const headers = { id: req.headers.get("svix-id"), timestamp: req.headers.get("svix-timestamp"), signature: req.headers.get("svix-signature") };
  if (!verifySvixSignature(secret, headers, raw)) return NextResponse.json({ error: "invalid signature" }, { status: 401 });

  let event: unknown;
  try {
    event = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: "invalid json" }, { status: 400 });
  }
  try {
    const outcome = await applyResendEvent(await getDb(), headers.id!, event as Parameters<typeof applyResendEvent>[2]);
    return NextResponse.json({ ok: true, outcome });
  } catch (e) {
    console.error("[webhook:resend] failed", e);
    return NextResponse.json({ error: "processing failed" }, { status: 500 });
  }
}

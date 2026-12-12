import { and, eq, isNotNull } from "drizzle-orm";
import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { telegramLinks } from "@/db/schema";
import { WORKSPACE_COOKIE, WORKSPACE_COOKIE_MAX_AGE } from "@/lib/workspace";

const ALLOWED = /^\/(queue|analytics|bloggers\/[0-9a-f-]{36})?$/;

/** Links from the bot open the chat's own workspace (the token is a secret only that chat received). */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const to = req.nextUrl.searchParams.get("to") ?? "/";
  const target = ALLOWED.test(to) ? to : "/";
  const db = await getDb();
  const [link] = await db
    .select({ workspaceId: telegramLinks.workspaceId })
    .from(telegramLinks)
    .where(and(eq(telegramLinks.linkToken, token), isNotNull(telegramLinks.chatId)))
    .limit(1);
  if (!link) return NextResponse.redirect(new URL("/", req.url), 303);
  const res = NextResponse.redirect(new URL(target, req.url), 303);
  res.cookies.set(WORKSPACE_COOKIE, link.workspaceId, {
    httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: WORKSPACE_COOKIE_MAX_AGE, path: "/",
  });
  return res;
}

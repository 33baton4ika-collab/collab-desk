import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { WORKSPACE_COOKIE, WORKSPACE_COOKIE_MAX_AGE, createDemoSandbox } from "@/lib/workspace";

/** Only same-site relative paths, so this endpoint can't be used as an open redirect. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/sandbox") ? raw : "/";
}

export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  try {
    const db = await getDb();
    const id = await createDemoSandbox(db);
    const res = NextResponse.redirect(new URL(next, req.url), 303);
    res.cookies.set(WORKSPACE_COOKIE, id, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: WORKSPACE_COOKIE_MAX_AGE,
      path: "/",
    });
    return res;
  } catch (e) {
    console.error("[sandbox] creation failed", e);
    return new NextResponse(
      "Не вдалося створити демо-пісочницю. Оновіть сторінку за хвилину. Якщо не допоможе, база даних тимчасово недоступна.",
      { status: 503, headers: { "content-type": "text/plain; charset=utf-8", "retry-after": "30" } },
    );
  }
}

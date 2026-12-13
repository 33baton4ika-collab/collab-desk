import { NextResponse, type NextRequest } from "next/server";
import { getDb } from "@/db/client";
import { isPrefetch, mayCreateSandbox } from "@/lib/sandbox-guard";
import { WORKSPACE_COOKIE, WORKSPACE_COOKIE_MAX_AGE, createDemoSandbox, hashIp } from "@/lib/workspace";

/** Only same-site relative paths, so this endpoint can't be used as an open redirect. */
function safeNext(raw: string | null): string {
  return raw && raw.startsWith("/") && !raw.startsWith("//") && !raw.startsWith("/sandbox") ? raw : "/";
}

function textPage(status: number, message: string, extra: Record<string, string> = {}) {
  return new NextResponse(message, { status, headers: { "content-type": "text/plain; charset=utf-8", ...extra } });
}

export async function GET(req: NextRequest) {
  const next = safeNext(req.nextUrl.searchParams.get("next"));
  const allowed = mayCreateSandbox({
    method: req.method,
    userAgent: req.headers.get("user-agent"),
    accept: req.headers.get("accept"),
    prefetch: isPrefetch(req.headers),
  });
  if (!allowed) return NextResponse.redirect(new URL("/about", req.url), 303);

  try {
    const db = await getDb();
    const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip");
    const r = await createDemoSandbox(db, { ipHash: hashIp(ip ?? null) });
    const id = r.ok ? r.id : r.reuseId;
    if (!id) {
      return textPage(
        429,
        "З вашої адреси створено забагато демо-пісочниць за останню годину. Спробуйте за кілька хвилин.",
        { "retry-after": "600" },
      );
    }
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
    return textPage(
      503,
      "Не вдалося створити демо-пісочницю. Оновіть сторінку за хвилину. Якщо не допоможе, база даних тимчасово недоступна.",
      { "retry-after": "30" },
    );
  }
}

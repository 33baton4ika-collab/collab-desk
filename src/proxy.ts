import { NextResponse, type NextRequest } from "next/server";
import { isPrefetch, mayCreateSandbox } from "@/lib/sandbox-guard";
import { WORKSPACE_COOKIE } from "@/lib/workspace-cookie";

/**
 * Cheap check only (no DB). A visitor without a sandbox cookie gets one created first;
 * bots, link previews, HEAD requests and prefetches see the static /about page instead.
 */
export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname + req.nextUrl.search;
  if (!req.cookies.get(WORKSPACE_COOKIE)) {
    const allowed = mayCreateSandbox({
      method: req.method,
      userAgent: req.headers.get("user-agent"),
      accept: req.headers.get("accept"),
      prefetch: isPrefetch(req.headers),
    });
    if (!allowed) return NextResponse.rewrite(new URL("/about", req.url));
    return NextResponse.redirect(new URL(`/sandbox/new?next=${encodeURIComponent(path)}`, req.url));
  }
  const headers = new Headers(req.headers);
  headers.set("x-pathname", path);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api|sandbox|open|about|guide|_next|samples|favicon.ico|robots.txt|.*\\.(?:svg|png|jpg|csv|ico|txt|xml)$).*)"],
};

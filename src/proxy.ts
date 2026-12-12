import { NextResponse, type NextRequest } from "next/server";
import { WORKSPACE_COOKIE } from "@/lib/workspace-cookie";

/**
 * Cheap check only (no DB): a visitor without a sandbox cookie gets one created first.
 * Passes the path along so server components can send the visitor back after re-creation.
 */
export function proxy(req: NextRequest) {
  const path = req.nextUrl.pathname + req.nextUrl.search;
  if (!req.cookies.get(WORKSPACE_COOKIE)) {
    return NextResponse.redirect(new URL(`/sandbox/new?next=${encodeURIComponent(path)}`, req.url));
  }
  const headers = new Headers(req.headers);
  headers.set("x-pathname", path);
  return NextResponse.next({ request: { headers } });
}

export const config = {
  matcher: ["/((?!api|sandbox|_next|samples|favicon.ico|.*\\.(?:svg|png|jpg|csv|ico|txt|xml)$).*)"],
};

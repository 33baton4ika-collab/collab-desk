/**
 * Which requests may create a demo sandbox. Runs in the proxy, so: no DB, no Node APIs.
 * A sandbox costs ~2 500 rows, so crawlers, link previews, HEAD checks and prefetches
 * get a static page instead.
 */

const BOT_UA =
  /bot|crawl|spider|slurp|preview|fetch|monitor|uptime|lighthouse|headless|curl|wget|python-requests|httpclient|axios|node-fetch|go-http|okhttp|java\/|facebookexternalhit|whatsapp|telegram|discord|slack|vercel-screenshot/i;

export type GuardInput = {
  method: string;
  userAgent: string | null;
  accept: string | null;
  /** Sec-Purpose / Purpose / Next-Router-Prefetch / X-Middleware-Prefetch */
  prefetch: boolean;
};

export function mayCreateSandbox(r: GuardInput): boolean {
  if (r.method !== "GET") return false;
  if (r.prefetch) return false;
  if (!r.userAgent || BOT_UA.test(r.userAgent)) return false;
  if (!r.accept?.includes("text/html")) return false; // real page navigations ask for HTML
  return true;
}

export function isPrefetch(h: Headers): boolean {
  return (
    !!h.get("next-router-prefetch") ||
    !!h.get("x-middleware-prefetch") ||
    /prefetch|prerender/i.test(h.get("sec-purpose") ?? "") ||
    /prefetch/i.test(h.get("purpose") ?? "")
  );
}

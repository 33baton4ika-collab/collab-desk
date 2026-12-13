/**
 * Share buttons in TikTok give short links (vt.tiktok.com/ZS…, vm.tiktok.com/…,
 * tiktok.com/t/…) that say nothing about the profile. The platform answers them
 * with a plain 301 to the full link (usually a video: tiktok.com/@author/video/…),
 * so we ask once, without following, and read the Location header.
 */

export type Fetcher = (url: string, init: RequestInit) => Promise<Response>;

const SHORT_HOSTS = new Set(["vt.tiktok.com", "vm.tiktok.com"]);

export function isShortLink(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`);
  } catch {
    return false;
  }
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (SHORT_HOSTS.has(host)) return true;
  return host === "tiktok.com" && url.pathname.startsWith("/t/");
}

/** Full link behind a short one, or null if the platform did not tell. Never throws. */
export async function resolveShortLink(raw: string, fetcher: Fetcher = fetch): Promise<string | null> {
  let current = /^[a-z]+:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`;
  for (let hop = 0; hop < 3 && isShortLink(current); hop++) {
    try {
      const res = await fetcher(current, {
        method: "GET",
        redirect: "manual",
        signal: AbortSignal.timeout(5000),
        headers: { "user-agent": "Mozilla/5.0 (compatible; CollabDesk import)" },
      });
      const location = res.headers.get("location");
      if (!location) return null;
      current = new URL(location, current).toString();
    } catch {
      return null;
    }
  }
  return isShortLink(current) ? null : current;
}

/**
 * Replace short links in place. Returns the rows whose link could not be opened,
 * so the import can explain the problem instead of a generic "not a profile".
 */
export async function expandShortLinks<T extends { profile_url?: string }>(
  rows: { rowNumber: number; data: T }[],
  fetcher: Fetcher = fetch,
): Promise<{ unresolved: Set<number> }> {
  const unresolved = new Set<number>();
  const targets = rows.filter((r) => r.data.profile_url && isShortLink(r.data.profile_url)).slice(0, 200);
  await Promise.all(
    targets.map(async (r) => {
      const full = await resolveShortLink(r.data.profile_url!, fetcher);
      if (full) r.data.profile_url = full;
      else unresolved.add(r.rowNumber);
    }),
  );
  return { unresolved };
}

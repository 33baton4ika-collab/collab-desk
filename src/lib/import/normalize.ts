import type { Platform } from "@/db/schema";

/**
 * Turning messy profile links and handles into stable keys for deduplication.
 *
 * The same blogger shows up in spreadsheets as `https://www.t.me/s/Olga_Cooks/`,
 * `t.me/olga_cooks?utm=…`, `@olga_cooks`… All of them must map to one key.
 */

export type NormalizedProfile = {
  platform: Platform;
  /** Canonical URL used for display and links, always https. */
  profileUrl: string;
  /** Dedup key: host + path, lowercase except case-sensitive IDs. */
  profileUrlNorm: string;
  /** Dedup key: handle without @, lowercase. */
  handleNorm: string;
};

export type NormalizeError = { field: "profile_url" | "handle" | "platform"; message: string };

const HOSTS: Record<string, Platform> = {
  "t.me": "telegram",
  "telegram.me": "telegram",
  "telegram.dog": "telegram",
  "youtube.com": "youtube",
  "instagram.com": "instagram",
  "instagr.am": "instagram",
  "tiktok.com": "tiktok",
};

const HANDLE_RE = /^[a-z0-9._-]{2,64}$/i;

export function normalizeHandle(raw: string | null | undefined): string {
  return (raw ?? "")
    .trim()
    .replace(/^@+/, "")
    .toLowerCase();
}

function stripHost(host: string): string {
  return host.toLowerCase().replace(/^(www|m|mobile|vm)\./, "");
}

function toUrl(raw: string): URL | null {
  const s = raw.trim();
  if (!s) return null;
  try {
    return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return null;
  }
}

/** Detect platform from a link. Returns null for non-URLs and unknown hosts. */
export function detectPlatform(rawUrl: string): Platform | null {
  const url = toUrl(rawUrl);
  if (!url || !url.hostname.includes(".")) return null;
  return HOSTS[stripHost(url.hostname)] ?? null;
}

type Canon = { path: string; handle: string | null };

/** Platform-specific path canonicalisation. Returns null if the path is not a profile. */
function canonicalPath(platform: Platform, segments: string[]): Canon | null {
  const [a, b] = segments;
  switch (platform) {
    case "telegram": {
      // t.me/s/<name> is the public web preview of the same channel
      const name = a === "s" ? b : a;
      if (!name) return null;
      if (name.startsWith("+") || name === "joinchat") {
        // private invite link: keep it as an opaque, case-sensitive key
        return { path: segments.join("/"), handle: null };
      }
      return { path: name.toLowerCase(), handle: name.toLowerCase() };
    }
    case "youtube": {
      if (!a) return null;
      if (a.startsWith("@")) return { path: a.toLowerCase(), handle: a.slice(1).toLowerCase() };
      if (a === "channel" && b) return { path: `channel/${b}`, handle: null }; // UC… IDs are case-sensitive
      if ((a === "c" || a === "user") && b) {
        return { path: `${a}/${b.toLowerCase()}`, handle: b.toLowerCase() };
      }
      if (["watch", "shorts", "playlist", "results", "feed"].includes(a)) return null;
      // legacy vanity URL youtube.com/<name>
      return { path: `c/${a.toLowerCase()}`, handle: a.toLowerCase() };
    }
    case "instagram": {
      if (!a || ["p", "reel", "reels", "stories", "explore"].includes(a)) return null;
      return { path: a.toLowerCase(), handle: a.toLowerCase() };
    }
    case "tiktok": {
      if (!a || !a.startsWith("@")) return null;
      return { path: a.toLowerCase(), handle: a.slice(1).toLowerCase() };
    }
  }
}

const CANON_HOST: Record<Platform, string> = {
  telegram: "t.me",
  youtube: "youtube.com",
  instagram: "instagram.com",
  tiktok: "tiktok.com",
};

/**
 * Normalize one contact. `platform` may be omitted if it can be detected from the link.
 * A profile link is required (the import spec treats it as the primary identity);
 * the handle is taken from the link when the column is empty.
 */
export function normalizeProfile(input: {
  platform?: Platform | null;
  profileUrl?: string | null;
  handle?: string | null;
}): { ok: true; value: NormalizedProfile } | { ok: false; error: NormalizeError } {
  const rawUrl = (input.profileUrl ?? "").trim();
  const handleFromField = normalizeHandle(input.handle);

  if (!rawUrl) {
    return { ok: false, error: { field: "profile_url", message: "немає посилання на профіль" } };
  }

  const url = toUrl(rawUrl);
  const detected = detectPlatform(rawUrl);
  if (!url || !detected) {
    return {
      ok: false,
      error: {
        field: "profile_url",
        message: `посилання «${rawUrl}» не схоже на профіль Telegram, YouTube, Instagram або TikTok`,
      },
    };
  }

  const platform = input.platform ?? detected;
  if (input.platform && input.platform !== detected) {
    return {
      ok: false,
      error: {
        field: "platform",
        message: `платформа «${input.platform}» не збігається з посиланням (${detected})`,
      },
    };
  }

  const segments = url.pathname
    .split("/")
    .map((s) => decodeURIComponent(s).trim())
    .filter(Boolean);
  const canon = canonicalPath(platform, segments);
  if (!canon) {
    return {
      ok: false,
      error: { field: "profile_url", message: `посилання «${rawUrl}» веде не на профіль, а на пост чи сторінку` },
    };
  }

  const handleNorm = handleFromField || canon.handle || "";
  if (!handleNorm) {
    return { ok: false, error: { field: "handle", message: "немає ніка, і його не вдалося взяти з посилання" } };
  }
  if (!HANDLE_RE.test(handleNorm)) {
    return { ok: false, error: { field: "handle", message: `нік «${input.handle ?? handleNorm}» містить недопустимі символи` } };
  }

  const profileUrlNorm = `${CANON_HOST[platform]}/${canon.path}`;
  return {
    ok: true,
    value: { platform, profileUrl: `https://${profileUrlNorm}`, profileUrlNorm, handleNorm },
  };
}


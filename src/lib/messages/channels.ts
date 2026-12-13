import type { Platform } from "@/db/schema";
import { normalizeHandle } from "@/lib/import/normalize";

/**
 * Where a letter can go, and how its text should look there.
 * Email opens a ready letter in the mail app (subject + body, just press Send).
 * DMs open the profile and copy a text without a subject, trimmed to the platform limit.
 */
export type ChannelKey = "email" | "dm" | "other";
export type Channel = {
  key: ChannelKey;
  kind: "email" | "telegram" | "instagram" | "tiktok" | "youtube" | "link";
  label: string;
  /** link to open (mailto for email) — built per message, see channelHref */
  open: string | null;
  /** what the icon copies when there is nothing to open */
  address: string | null;
  /** max characters a DM accepts (null = no practical limit) */
  limit: number | null;
};

const DM_LIMIT: Record<Platform, number | null> = { telegram: 4096, instagram: 1000, tiktok: 6000, youtube: null };

export function channelsFor(b: {
  platform: Platform; profileUrl: string; email: string | null; contactOther: string | null;
}): Channel[] {
  const out: Channel[] = [];
  if (b.email) out.push({ key: "email", kind: "email", label: `пошта ${b.email}`, open: null, address: b.email, limit: null });
  // YouTube has no direct messages: the profile is where the business email lives
  if (b.platform !== "youtube") {
    out.push({ key: "dm", kind: b.platform, label: `особисті ${platformName(b.platform)}`, open: b.profileUrl, address: null, limit: DM_LIMIT[b.platform] });
  } else {
    out.push({ key: "dm", kind: "youtube", label: "канал YouTube (контакти в «Про канал»)", open: b.profileUrl, address: null, limit: null });
  }
  const other = otherContact(b.contactOther);
  if (other) out.push(other);
  return out;
}

function platformName(p: Platform) {
  return { telegram: "Telegram", instagram: "Instagram", tiktok: "TikTok", youtube: "YouTube" }[p];
}

/** "@manager" → Telegram DM; a URL → open it; anything else (phone, note) → copy. */
function otherContact(raw: string | null): Channel | null {
  const v = raw?.trim();
  if (!v) return null;
  if (/^https:\/\/[^\s]+$/i.test(v)) return { key: "other", kind: "link", label: `інший контакт ${v}`, open: v, address: null, limit: null };
  if (/^@[\w.]{4,}$/.test(v)) {
    return { key: "other", kind: "telegram", label: `інший контакт ${v} (Telegram)`, open: `https://t.me/${normalizeHandle(v)}`, address: v, limit: DM_LIMIT.telegram };
  }
  return { key: "other", kind: "link", label: `інший контакт ${v}`, open: null, address: v, limit: null };
}

/** Text for a channel: email keeps the letter as is; DMs drop the subject and fit the limit by whole paragraphs. */
export function textFor(ch: Channel, m: { subject: string; body: string }): string {
  if (ch.kind === "email") return m.body;
  if (!ch.limit || m.body.length <= ch.limit) return m.body;
  const paras = m.body.split(/\n{2,}/);
  const sign = paras.length > 1 ? paras[paras.length - 1] : "";
  const kept: string[] = [];
  for (const p of paras.slice(0, -1)) {
    const next = [...kept, p, sign].join("\n\n");
    if (next.length > ch.limit) break;
    kept.push(p);
  }
  const fitted = [...kept, sign].filter(Boolean).join("\n\n");
  return fitted.length <= ch.limit && kept.length ? fitted : `${m.body.slice(0, ch.limit - 1).trimEnd()}…`;
}

/** Ready-to-send links: mailto with subject and body for email; the profile for DMs. */
export function channelHref(ch: Channel, m: { subject: string; body: string } | null): string | null {
  if (ch.kind === "email" && ch.address) {
    if (!m) return `mailto:${ch.address}`;
    return `mailto:${ch.address}?subject=${encodeURIComponent(m.subject)}&body=${encodeURIComponent(m.body)}`;
  }
  return ch.open;
}

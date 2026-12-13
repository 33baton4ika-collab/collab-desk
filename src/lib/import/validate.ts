import { z } from "zod";
import type { ImportRowError, Platform } from "@/db/schema";
import { parseCompactNumber } from "@/lib/stats/compact-number";
import { normalizeProfile, type NormalizedProfile } from "./normalize";
import type { RawRow } from "./parse";

export type Contact = NormalizedProfile & {
  rowNumber: number;
  name: string;
  handle: string;
  niche: string | null;
  email: string | null;
  contactOther: string | null;
  notes: string | null;
  subscribers: number | null;
};

const PLATFORM_ALIASES: Record<string, Platform> = {
  telegram: "telegram", tg: "telegram", "телеграм": "telegram", "телеграмм": "telegram",
  youtube: "youtube", yt: "youtube", "ютуб": "youtube", "ютюб": "youtube",
  instagram: "instagram", insta: "instagram", ig: "instagram", "інстаграм": "instagram", "инстаграм": "instagram", "інста": "instagram", "инста": "instagram",
  tiktok: "tiktok", tt: "tiktok", "тікток": "tiktok", "тикток": "tiktok", "tik tok": "tiktok",
};

export function parsePlatform(raw: string | undefined): Platform | null | "invalid" {
  if (!raw?.trim()) return null;
  return PLATFORM_ALIASES[raw.trim().toLowerCase()] ?? "invalid";
}

const emailSchema = z.email();
const LIMITS = { name: 200, niche: 100, notes: 2000, contact: 300 } as const;

/** Validate and normalize one row. Never throws: every problem becomes a readable error. */
export function validateRow(
  rowNumber: number,
  row: RawRow,
): { ok: true; contact: Contact; warnings: ImportRowError[] } | { ok: false; errors: ImportRowError[] } {
  const errors: ImportRowError[] = [];
  const warnings: ImportRowError[] = [];
  const err = (field: string, message: string) => errors.push({ row: rowNumber, field, message });

  const platform = parsePlatform(row.platform);
  if (platform === "invalid") {
    err("platform", `невідома платформа «${row.platform}» (підтримуються Telegram, YouTube, Instagram, TikTok)`);
  }

  const norm = normalizeProfile({
    profileUrl: row.profile_url,
    handle: row.handle,
    platform: platform === "invalid" ? null : platform,
  });
  if (!norm.ok) err(norm.error.field, norm.error.message);

  // one "contact" column may hold an email or something else (Telegram @, phone…)
  let email: string | null = null;
  let contactOther: string | null = null;
  const emailRaw = row.email ?? (row.contact && row.contact.includes("@") && !row.contact.startsWith("@") ? row.contact : undefined);
  if (emailRaw) {
    const parsed = emailSchema.safeParse(emailRaw.trim().toLowerCase());
    if (parsed.success) email = parsed.data;
    else err("email", `email «${emailRaw}» має неправильний формат`);
  }
  if (row.contact && row.contact !== emailRaw) contactOther = row.contact;

  for (const [field, max] of Object.entries(LIMITS)) {
    const v = row[field as keyof RawRow];
    if (v && v.length > max) err(field, `поле «${field}» задовге (${v.length} символів, максимум ${max})`);
  }

  let subscribers: number | null = null;
  if (row.subscribers?.trim()) {
    subscribers = parseCompactNumber(row.subscribers);
    if (subscribers === null) warnings.push({ row: rowNumber, field: "subscribers", message: `не вдалося прочитати кількість підписників «${row.subscribers}»: пропущено` });
  }

  if (errors.length || !norm.ok) return { ok: false, errors };

  let name = row.name?.trim() ?? "";
  if (!name) {
    name = `@${norm.value.handleNorm}`;
    warnings.push({ row: rowNumber, field: "name", message: "немає імені, використано нік" });
  }
  if (!email && !contactOther) {
    warnings.push({ row: rowNumber, field: "contact", message: "немає email чи іншого контакту: написати не вийде, поки не додасте" });
  }

  return {
    ok: true,
    warnings,
    contact: {
      ...norm.value,
      rowNumber,
      name,
      handle: row.handle?.trim().replace(/^@+/, "") || norm.value.handleNorm,
      niche: row.niche?.trim().toLowerCase() || null,
      email,
      contactOther,
      notes: row.notes?.trim() || null,
      subscribers,
    },
  };
}

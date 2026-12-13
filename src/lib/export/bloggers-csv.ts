import { asc, eq, sql } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers } from "@/db/schema";
import { PLATFORM_LABEL } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/funnel/statuses";

/** The same headers the importer reads, so an exported sheet can be edited and imported back. */
export const SHEET_HEADERS = ["Ім'я", "Нік", "Платформа", "Посилання", "Ніша", "Email", "Інший контакт", "Підписники", "Нотатки"] as const;

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // a leading = + - (or @ with a call, like @SUM(…)) would run as a formula in Excel/Sheets; plain @handles stay as they are
  const safe = /^[=+\-]/.test(s) || /^@.*\(/.test(s) ? `'${s}` : s;
  return /[",\n;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows: unknown[][]) => "﻿" + rows.map((r) => r.map(cell).join(",")).join("\r\n") + "\r\n";

/** Template with two example rows that show every accepted format. */
export function templateCsv() {
  return toCsv([
    [...SHEET_HEADERS],
    ["Олена Приклад", "@olena_cooks", "Telegram", "https://t.me/olena_cooks", "food", "olena@example.com", "", "12 400", "Знайшли через підбірку"],
    ["Максим Приклад", "@max_tech", "YouTube", "https://www.youtube.com/@max_tech", "tech", "", "@max_manager", "86 тис", ""],
  ]);
}

const latestSubs = sql<number | null>`(
  select s.subscribers from ${bloggerStats} s
  where s.blogger_id = "bloggers"."id" and s.status = 'ok'
  order by s.fetched_at desc limit 1
)`;

/** Whole base of a workspace, import headers first, then funnel info for reading. */
export async function bloggersCsv(db: DB, workspaceId: string) {
  const rows = await db
    .select({
      name: bloggers.name, handle: bloggers.handle, platform: bloggers.platform, url: bloggers.profileUrl, niche: bloggers.niche,
      email: bloggers.email, other: bloggers.contactOther, subs: latestSubs, notes: bloggers.notes, status: bloggers.status, updated: bloggers.updatedAt,
    })
    .from(bloggers)
    .where(eq(bloggers.workspaceId, workspaceId))
    .orderBy(asc(bloggers.name));
  return toCsv([
    [...SHEET_HEADERS, "Статус", "Оновлено"],
    ...rows.map((r) => [
      r.name, `@${r.handle}`, PLATFORM_LABEL[r.platform], r.url, r.niche, r.email, r.other, r.subs, r.notes,
      STATUS_LABEL[r.status], r.updated.toISOString().slice(0, 10),
    ]),
  ]);
}

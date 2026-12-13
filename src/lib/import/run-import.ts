import { eq } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggerStats, bloggers, importBatches, statusHistory, type ImportRowError } from "@/db/schema";
import { dedupe } from "./dedupe";
import type { ParsedTable } from "./parse";
import { expandShortLinks, type Fetcher } from "./short-links";
import { validateRow, type Contact } from "./validate";

export type ImportReport = {
  batchId: string | null;
  total: number;
  created: number;
  duplicates: ImportRowError[];
  errors: ImportRowError[];
  warnings: ImportRowError[];
  tableErrors: string[];
  unknownColumns: string[];
};

const MAX_ROWS = 2000;

/**
 * Validate → normalize → dedupe → insert. Bad rows are reported and skipped;
 * they never abort the import. Only a broken table (e.g. no link column) stops it.
 */
export async function importTable(
  db: DB,
  workspaceId: string,
  table: ParsedTable,
  source: "csv" | "sheets" | "sample",
  opts: { isSynthetic?: boolean; fetcher?: Fetcher } = {},
): Promise<ImportReport> {
  const report: ImportReport = {
    batchId: null,
    total: table.rows.length,
    created: 0,
    duplicates: [],
    errors: [],
    warnings: [],
    tableErrors: [...table.tableErrors],
    unknownColumns: table.unknownColumns,
  };

  if (table.rows.length > MAX_ROWS) {
    report.tableErrors.push(`забагато рядків (${table.rows.length}), максимум ${MAX_ROWS} за один імпорт`);
  }
  if (table.rows.length === 0 && report.tableErrors.length === 0) {
    report.tableErrors.push("у таблиці немає рядків з даними");
  }
  // Without a link column every row would fail with the same error: report it once instead.
  if (report.tableErrors.some((e) => e.includes("колонку") || e.includes("забагато"))) return report;

  const { unresolved } = await expandShortLinks(table.rows, opts.fetcher);

  const valid: Contact[] = [];
  for (const { rowNumber, data } of table.rows) {
    if (unresolved.has(rowNumber)) {
      report.errors.push({
        row: rowNumber,
        field: "profile_url",
        kind: "error",
        message: `коротке посилання «${data.profile_url}» не вдалося відкрити; вставте посилання на профіль, наприклад tiktok.com/@нік`,
      });
      continue;
    }
    const r = validateRow(rowNumber, data);
    if (r.ok) {
      valid.push(r.contact);
      report.warnings.push(...r.warnings);
    } else {
      report.errors.push(...r.errors.map((e) => ({ ...e, kind: "error" as const })));
    }
  }

  const existing = await db
    .select({ platform: bloggers.platform, profileUrlNorm: bloggers.profileUrlNorm, handleNorm: bloggers.handleNorm })
    .from(bloggers)
    .where(eq(bloggers.workspaceId, workspaceId));

  const { unique, duplicates } = dedupe(valid, existing);
  report.duplicates = duplicates.map((d) => ({ row: d.item.rowNumber, message: d.reason, kind: "duplicate" as const }));

  await db.transaction(async (tx) => {
    if (unique.length) {
      const inserted = await tx
        .insert(bloggers)
        .values(
          unique.map((c) => ({
            workspaceId,
            name: c.name,
            handle: c.handle,
            handleNorm: c.handleNorm,
            platform: c.platform,
            profileUrl: c.profileUrl,
            profileUrlNorm: c.profileUrlNorm,
            niche: c.niche,
            email: c.email,
            contactOther: c.contactOther,
            notes: c.notes,
            isSynthetic: opts.isSynthetic ?? false,
          })),
        )
        // a concurrent import may have inserted the same blogger a moment ago
        .onConflictDoNothing()
        .returning({ id: bloggers.id, profileUrlNorm: bloggers.profileUrlNorm });
      // follower counts from the sheet become the first (manual) stats record
      const subs = new Map(unique.map((c) => [c.profileUrlNorm, c.subscribers]));
      const stats = inserted.flatMap((b) => {
        const n = subs.get(b.profileUrlNorm);
        return n != null ? [{ bloggerId: b.id, source: "manual" as const, status: "ok" as const, subscribers: n }] : [];
      });
      if (stats.length) await tx.insert(bloggerStats).values(stats);

      report.created = inserted.length;
      if (inserted.length < unique.length) {
        const got = new Set(inserted.map((r) => r.profileUrlNorm));
        for (const c of unique) {
          if (!got.has(c.profileUrlNorm)) {
            report.duplicates.push({ row: c.rowNumber, message: "дубль: щойно доданий паралельним імпортом", kind: "duplicate" });
          }
        }
      }
      if (inserted.length) {
        await tx
          .insert(statusHistory)
          .values(inserted.map((b) => ({ bloggerId: b.id, fromStatus: null, toStatus: "new" as const, actor: "user" as const })));
      }
    }

    const [batch] = await tx
      .insert(importBatches)
      .values({
        workspaceId,
        source,
        total: report.total,
        created: report.created,
        duplicates: report.duplicates.length,
        rowErrors: [...report.errors, ...report.duplicates],
      })
      .returning({ id: importBatches.id });
    report.batchId = batch.id;
  });

  report.duplicates.sort((a, b) => a.row - b.row);
  return report;
}

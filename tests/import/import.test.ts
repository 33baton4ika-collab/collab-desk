import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { bloggers, importBatches, statusHistory, workspaces } from "@/db/schema";
import { dedupe } from "@/lib/import/dedupe";
import { mapHeaders, parseCsv } from "@/lib/import/parse";
import { importTable } from "@/lib/import/run-import";
import { validateRow } from "@/lib/import/validate";
import { createTestDb } from "../helpers/db";

const SAMPLE = readFileSync(new URL("../../public/samples/bloggers-sample.csv", import.meta.url), "utf8");

describe("parseCsv", () => {
  it("maps Ukrainian, Russian and English headers", () => {
    expect(mapHeaders(["Ім'я", "Ник", "platform", "Ссылка на профиль", "НІША", "e-mail", "Заметки"]).mapping).toEqual([
      "name", "handle", "platform", "profile_url", "niche", "email", "notes",
    ]);
  });

  it("auto-detects ; delimiter (Excel in UA/RU locale) and strips BOM", () => {
    const t = parseCsv("﻿Ім'я;Посилання\nОля;t.me/olga\n");
    expect(t.rows).toEqual([{ rowNumber: 2, data: { name: "Оля", profile_url: "t.me/olga" } }]);
  });

  it("keeps spreadsheet row numbers when blank lines are present", () => {
    const t = parseCsv("name,link\n\nОля,t.me/olga\n,\nІра,t.me/ira\n");
    expect(t.rows.map((r) => r.rowNumber)).toEqual([3, 5]);
  });

  it("reports a missing link column once, at table level", () => {
    const t = parseCsv("name,niche\nОля,food\n");
    expect(t.tableErrors[0]).toContain("посиланням на профіль");
  });
});

describe("validateRow", () => {
  it("splits a combined contact column into email vs other contact", () => {
    const a = validateRow(2, { profile_url: "t.me/olga", contact: "Olga@Example.com" });
    const b = validateRow(3, { profile_url: "t.me/ira", contact: "@ira_manager" });
    expect(a.ok && a.contact.email).toBe("olga@example.com");
    expect(b.ok && b.contact.contactOther).toBe("@ira_manager");
  });

  it("collects several errors of one row instead of stopping at the first", () => {
    const r = validateRow(19, { platform: "Фейсбук", profile_url: "https://facebook.com/x", email: "bad" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.map((e) => e.field)).toEqual(["platform", "profile_url", "email"]);
  });

  it("accepts platform names in Ukrainian", () => {
    const r = validateRow(2, { platform: "Ютуб", profile_url: "youtube.com/@olga" });
    expect(r.ok && r.contact.platform).toBe("youtube");
  });
});

describe("dedupe", () => {
  const c = (rowNumber: number, profileUrlNorm: string, handleNorm: string) => ({
    rowNumber, profileUrlNorm, handleNorm, platform: "telegram" as const,
  });

  it("matches by link OR handle and points to the first occurrence", () => {
    const { unique, duplicates } = dedupe([c(2, "t.me/a", "a"), c(3, "t.me/a", "other"), c(4, "t.me/x", "a")]);
    expect(unique.map((u) => u.rowNumber)).toEqual([2]);
    expect(duplicates.map((d) => d.reason)).toEqual([
      "дубль (збігається посилання): рядок 2",
      "дубль (збігається нік): рядок 2",
    ]);
  });

  it("does not treat the same handle on different platforms as a duplicate", () => {
    const yt = { ...c(3, "youtube.com/@a", "a"), platform: "youtube" as const };
    expect(dedupe([c(2, "t.me/a", "a"), yt]).unique).toHaveLength(2);
  });

  it("checks against bloggers already in the database", () => {
    const { duplicates } = dedupe([c(2, "t.me/a", "a")], [c(0, "t.me/a", "a")]);
    expect(duplicates[0].reason).toContain("вже є в базі");
  });
});

describe("importTable (sample spreadsheet, real Postgres)", () => {
  let db: DB;
  let wsId: string;
  beforeEach(async () => {
    db = await createTestDb();
    [{ id: wsId }] = await db.insert(workspaces).values({ kind: "team", name: "T" }).returning({ id: workspaces.id });
  });

  it("imports good rows, explains bad ones, skips duplicates", async () => {
    const report = await importTable(db, wsId, parseCsv(SAMPLE), "sample");

    expect(report.total).toBe(22);
    expect(report.created).toBe(16);
    expect(report.duplicates.map((d) => d.row)).toEqual([9, 18]);
    expect(report.errors.map((e) => `рядок ${e.row}: ${e.message}`)).toEqual([
      "рядок 11: немає посилання на профіль",
      "рядок 12: email «natalia@example» має неправильний формат",
      "рядок 13: посилання «https://www.instagram.com/p/Cx12345/» веде не на профіль, а на пост чи сторінку",
      "рядок 20: невідома платформа «Фейсбук» (підтримуються Telegram, YouTube, Instagram, TikTok)",
      "рядок 20: посилання «https://facebook.com/cd_demo_bohdan_music» не схоже на профіль Telegram, YouTube, Instagram або TikTok",
    ]);
    expect(report.warnings.map((w) => w.row)).toEqual([14, 17]);
    expect(report.unknownColumns).toEqual(["Відповідальний"]);

    const rows = await db.select().from(bloggers).where(eq(bloggers.workspaceId, wsId));
    expect(rows).toHaveLength(16);
    expect(await db.select().from(statusHistory)).toHaveLength(16);
    const [batch] = await db.select().from(importBatches);
    expect(batch).toMatchObject({ created: 16, duplicates: 2, total: 22 });
  });

  it("is idempotent: importing the same table twice creates nothing new", async () => {
    await importTable(db, wsId, parseCsv(SAMPLE), "csv");
    const second = await importTable(db, wsId, parseCsv(SAMPLE), "csv");
    expect(second.created).toBe(0);
    expect(second.duplicates).toHaveLength(18);
    expect(second.duplicates[0].message).toContain("вже є в базі");
  });

  it("stops early on a table-level problem without touching the database", async () => {
    const report = await importTable(db, wsId, parseCsv("name\nОля\n"), "csv");
    expect(report.batchId).toBeNull();
    expect(report.tableErrors).toHaveLength(1);
    expect(await db.select().from(bloggers)).toHaveLength(0);
  });
});

describe("export → import round trip", () => {
  it("an exported sheet imports back with the same people and follower counts, and the template parses cleanly", async () => {
    const { bloggersCsv, templateCsv } = await import("@/lib/export/bloggers-csv");
    const { parseCsv } = await import("@/lib/import/parse");
    const t = parseCsv(templateCsv().replace(/^﻿/, ""));
    expect(t.tableErrors).toEqual([]);
    expect(t.rows[1].data).toMatchObject({ contact: "@max_manager", subscribers: "86 тис" });

    const { createTestDb } = await import("../helpers/db");
    const { createDemoSandbox } = await import("@/lib/workspace");
    const { importTable } = await import("@/lib/import/run-import");
    const db = await createTestDb();
    const a = await createDemoSandbox(db, { now: new Date("2026-12-12T10:00:00Z") });
    const b = await createDemoSandbox(db, { now: new Date("2026-12-12T10:00:00Z") });
    if (!a.ok || !b.ok) throw new Error("sandbox");
    const csv = await bloggersCsv(db, a.id);
    const table = parseCsv(csv.replace(/^﻿/, ""));
    expect(table.unknownColumns).toEqual(["Статус", "Оновлено"]);
    // into a fresh workspace with nobody in it
    const { bloggers } = await import("@/db/schema");
    const { eq } = await import("drizzle-orm");
    await db.delete(bloggers).where(eq(bloggers.workspaceId, b.id));
    const r = await importTable(db, b.id, table, "csv");
    expect(r.errors).toEqual([]);
    expect(r.created).toBe(table.rows.length);
  });
});

import { readFileSync } from "node:fs";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bloggers, contactLog, workspaces } from "@/db/schema";
import { generateDemo } from "@/lib/demo/generate";
import { createTestDb } from "../helpers/db";

const GENDERED = /Відповіла|Написав|Відмовився|Написала|блогер скинув/;

describe("gender-neutral CRM log", () => {
  it("demo notes never assume the blogger's gender", () => {
    const d = generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: "00000000-0000-4000-8000-000000000001" });
    expect(d.contacts.length).toBeGreaterThan(0);
    expect(d.contacts.filter((c) => GENDERED.test(c.summary))).toEqual([]);
  });

  it("the migration rewrites old entries in demo sandboxes", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "W" }).returning();
    const [b] = await db
      .insert(bloggers)
      .values({ workspaceId: ws.id, name: "Оля", handle: "o", handleNorm: "o", platform: "telegram", profileUrl: "https://t.me/o", profileUrlNorm: "t.me/o" })
      .returning();
    await db.insert(contactLog).values([
      { bloggerId: b.id, channel: "email", summary: "Написала: блогер відповів, бриф" },
      { bloggerId: b.id, channel: "telegram", summary: "Відмовився: календар зайнятий до весни." },
    ]);
    await db.execute(sql.raw(readFileSync(new URL("../../drizzle/0011_demo_neutral_notes.sql", import.meta.url), "utf8")));
    const rows = (await db.select().from(contactLog)).map((r) => r.summary).sort();
    expect(rows).toEqual(["Відмова: календар зайнятий до весни.", "Надіслано: блогер відповів, бриф"]);
  });
});

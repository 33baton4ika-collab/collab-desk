import { beforeAll, describe, expect, it } from "vitest";
import type { DB } from "@/db/client";
import { listBloggers, parseListParams } from "@/lib/queries/bloggers";
import { createDemoSandbox } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

describe("parseListParams", () => {
  it("ignores garbage in the URL instead of failing", () => {
    expect(parseListParams({ status: "hacked", platform: "myspace", page: "-3", sort: "x" })).toEqual({ sort: "updated", page: 1 });
  });
  it("takes the first value of repeated params", () => {
    expect(parseListParams({ status: ["replied", "sent"] }).status).toBe("replied");
  });
});

describe("listBloggers", () => {
  let db: DB;
  let ws: string;
  beforeAll(async () => {
    db = await createTestDb();
    const r = await createDemoSandbox(db, { now: new Date("2026-12-12T10:00:00Z") });
    if (!r.ok) throw new Error("sandbox not created");
    ws = r.id;
  });

  it("paginates 200 demo bloggers by 50", async () => {
    const r = await listBloggers(db, ws, parseListParams({ page: "4" }));
    expect(r.total).toBe(200);
    expect(r.pages).toBe(4);
    expect(r.rows).toHaveLength(50);
  });

  it("filters by status and platform together", async () => {
    const r = await listBloggers(db, ws, parseListParams({ status: "replied", platform: "telegram" }));
    expect(r.rows.every((b) => b.status === "replied" && b.platform === "telegram")).toBe(true);
  });

  it("searches name/handle case-insensitively and treats % and _ literally", async () => {
    const r = await listBloggers(db, ws, parseListParams({ q: "DEMO_" }));
    expect(r.total).toBe(200); // all handles start with demo_
    expect((await listBloggers(db, ws, parseListParams({ q: "%" }))).total).toBe(0);
  });

  it("sorts by subscribers, biggest first", async () => {
    const { rows } = await listBloggers(db, ws, parseListParams({ sort: "subscribers" }));
    const subs = rows.map((r) => r.subscribers!);
    expect(subs.every((n) => typeof n === "number")).toBe(true);
    expect(subs).toEqual([...subs].sort((a, b) => b - a));
  });
});

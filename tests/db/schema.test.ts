import { describe, expect, it } from "vitest";
import { bloggers, workspaces } from "@/db/schema";
import { createTestDb } from "../helpers/db";

describe("database schema", () => {
  it("applies migrations and enforces per-workspace uniqueness of normalized profile URL", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "team", name: "Test" }).returning();
    const [other] = await db.insert(workspaces).values({ kind: "team", name: "Other" }).returning();

    const row = {
      name: "Ольга",
      handle: "olga",
      handleNorm: "olga",
      platform: "telegram" as const,
      profileUrl: "https://t.me/olga",
      profileUrlNorm: "t.me/olga",
    };

    await db.insert(bloggers).values({ ...row, workspaceId: ws.id });
    // same blogger in another workspace (another demo sandbox) is fine
    await db.insert(bloggers).values({ ...row, workspaceId: other.id });
    // duplicate inside one workspace is rejected by the DB, not only by app code
    await expect(
      db.insert(bloggers).values({ ...row, handleNorm: "olga2", workspaceId: ws.id }),
    ).rejects.toThrow();
  });

  it("fills default workspace settings", async () => {
    const db = await createTestDb();
    const [ws] = await db.insert(workspaces).values({ kind: "demo", name: "Demo" }).returning();
    expect(ws.settings.maxFollowups).toBe(2);
    expect(ws.settings.followupAfterDays).toBeGreaterThan(0);
  });
});

import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { bloggers, messages, workspaces } from "@/db/schema";
import { createDemoSandbox, resolveWorkspace } from "@/lib/workspace";
import { createTestDb } from "../helpers/db";

describe("demo sandboxes", () => {
  it("gives every visitor an independent copy of the same dataset", async () => {
    const db = await createTestDb();
    const ra = await createDemoSandbox(db);
    const rb = await createDemoSandbox(db); // would hit duplicate primary/provider keys without rekeying
    if (!ra.ok || !rb.ok) throw new Error("sandbox not created");
    const [a, b] = [ra.id, rb.id];

    const count = async (ws: string) => db.$count(bloggers, eq(bloggers.workspaceId, ws));
    expect(await count(a)).toBe(200);
    expect(await count(b)).toBe(200);

    // editing one sandbox does not touch the other
    await db.update(bloggers).set({ notes: "змінено" }).where(eq(bloggers.workspaceId, a));
    const [fromB] = await db.select().from(bloggers).where(eq(bloggers.workspaceId, b)).limit(1);
    expect(fromB.notes).not.toBe("змінено");

    // messages of each sandbox point at that sandbox's bloggers
    const ms = await db.select({ bw: bloggers.workspaceId, mw: messages.workspaceId }).from(messages).innerJoin(bloggers, eq(messages.bloggerId, bloggers.id));
    expect(ms.every((m) => m.bw === m.mw)).toBe(true);
  });

  it("rejects malformed, unknown and reference-seed workspace ids from the cookie", async () => {
    const db = await createTestDb();
    const [seed] = await db.insert(workspaces).values({ kind: "seed", name: "Seed" }).returning();
    expect(await resolveWorkspace(db, undefined)).toBeNull();
    expect(await resolveWorkspace(db, "'; drop table bloggers; --")).toBeNull();
    expect(await resolveWorkspace(db, "00000000-0000-4000-8000-000000000000")).toBeNull();
    expect(await resolveWorkspace(db, seed.id)).toBeNull();
  });
});

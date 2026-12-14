import { and, asc, desc, eq, ilike, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import type { DB } from "@/db/client";
import { PLATFORMS, bloggerStats, bloggerStatus, bloggers, contactLog, deals, messages, statusHistory } from "@/db/schema";

export const PAGE_SIZE = 50;

/** URL search params → validated filters. Garbage in the URL is ignored, never an error page. */
export const listParamsSchema = z.object({
  q: z.string().trim().max(100).optional().catch(undefined),
  status: z.enum(bloggerStatus.enumValues).optional().catch(undefined),
  platform: z.enum(PLATFORMS).optional().catch(undefined),
  niche: z.string().trim().max(50).optional().catch(undefined),
  sort: z.enum(["updated", "name", "subscribers"]).default("updated").catch("updated"),
  page: z.coerce.number().int().min(1).max(1000).default(1).catch(1),
});
export type ListParams = z.infer<typeof listParamsSchema>;

export function parseListParams(sp: Record<string, string | string[] | undefined>): ListParams {
  const flat = Object.fromEntries(Object.entries(sp).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v || undefined]));
  return listParamsSchema.parse(flat);
}

/**
 * Latest successful subscriber count per blogger. The outer column is written out in full:
 * `${bloggers.id}` renders as a bare "id" here, which Postgres resolves to s.id.
 */
const subscribers = sql<number | null>`(
  select s.subscribers from ${bloggerStats} s
  where s.blogger_id = "bloggers"."id" and s.status = 'ok'
  order by s.fetched_at desc limit 1
)`;

export async function listBloggers(db: DB, workspaceId: string, p: ListParams) {
  const where: SQL[] = [eq(bloggers.workspaceId, workspaceId)];
  if (p.status) where.push(eq(bloggers.status, p.status));
  if (p.platform) where.push(eq(bloggers.platform, p.platform));
  if (p.niche) where.push(eq(bloggers.niche, p.niche));
  if (p.q) {
    const like = `%${p.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    where.push(or(ilike(bloggers.name, like), ilike(bloggers.handle, like), ilike(bloggers.email, like))!);
  }
  const order =
    p.sort === "name" ? [asc(bloggers.name)] : p.sort === "subscribers" ? [sql`${subscribers} desc nulls last`] : [desc(bloggers.updatedAt)];

  const [rows, total, niches] = await Promise.all([
    db
      .select({
        id: bloggers.id, name: bloggers.name, handle: bloggers.handle, platform: bloggers.platform, niche: bloggers.niche,
        status: bloggers.status, updatedAt: bloggers.updatedAt, email: bloggers.email, subscribers,
      })
      .from(bloggers)
      .where(and(...where))
      .orderBy(...order, asc(bloggers.id))
      .limit(PAGE_SIZE)
      .offset((p.page - 1) * PAGE_SIZE),
    db.$count(bloggers, and(...where)),
    db
      .selectDistinct({ niche: bloggers.niche })
      .from(bloggers)
      .where(and(eq(bloggers.workspaceId, workspaceId), sql`${bloggers.niche} is not null`))
      .orderBy(bloggers.niche),
  ]);
  return { rows, total, pages: Math.max(1, Math.ceil(total / PAGE_SIZE)), niches: niches.map((n) => n.niche!) };
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getBlogger(db: DB, workspaceId: string, id: string) {
  if (!UUID_RE.test(id)) return null;
  const [b] = await db.select().from(bloggers).where(and(eq(bloggers.id, id), eq(bloggers.workspaceId, workspaceId))).limit(1);
  if (!b) return null;
  const [stats, msgs, history, contacts, deal] = await Promise.all([
    db.select().from(bloggerStats).where(eq(bloggerStats.bloggerId, id)).orderBy(desc(bloggerStats.fetchedAt)).limit(10),
    db.select().from(messages).where(eq(messages.bloggerId, id)).orderBy(desc(messages.createdAt)),
    db.select().from(statusHistory).where(eq(statusHistory.bloggerId, id)).orderBy(desc(statusHistory.at), desc(statusHistory.id)),
    db.select().from(contactLog).where(eq(contactLog.bloggerId, id)).orderBy(desc(contactLog.at)),
    db.select().from(deals).where(eq(deals.bloggerId, id)).limit(1),
  ]);
  return {
    blogger: b,
    latestOk: stats.find((s) => s.status === "ok") ?? null,
    lastFailed: stats[0]?.status === "failed" ? stats[0] : null,
    messages: msgs,
    history,
    contacts,
    deal: deal[0] ?? null,
  };
}

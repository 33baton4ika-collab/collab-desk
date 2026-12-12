import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, type WorkspaceSettings } from "@/db/schema";
import { loadOutreach, sizeByBlogger } from "./dataset";
import { crossValidatedAuc, featuresOf, score, train } from "./scoring";
import { bestSlot, computeSlices, findings, overall } from "./slices";

/**
 * A letter sent yesterday has not "failed to get a reply" yet. Counting it as a non-reply drags every
 * rate down and hides real patterns, so only letters whose whole follow-up cycle is over are analysed:
 * followupAfterDays × (maxFollowups + 1) days, or earlier if the blogger already answered.
 */
export function maturityDays(s: Pick<WorkspaceSettings, "followupAfterDays" | "maxFollowups">) {
  return s.followupAfterDays * (s.maxFollowups + 1);
}

export async function getAnalytics(
  db: DB,
  workspaceId: string,
  settings: Pick<WorkspaceSettings, "followupAfterDays" | "maxFollowups"> = { followupAfterDays: 5, maxFollowups: 2 },
  now = new Date(),
) {
  const all = await loadOutreach(db, workspaceId);
  const cutoff = now.getTime() - maturityDays(settings) * 86_400_000;
  const rows = all.filter((r) => r.sentAt.getTime() <= cutoff);
  const pending = all.length - rows.length;
  const dims = computeSlices(rows);
  const labelled = rows.map((r) => ({ features: featuresOf(r), replied: r.replied }));
  const model = train(labelled);

  // whom to write first: bloggers not contacted yet, best score first
  const fresh = await db
    .select({ id: bloggers.id, name: bloggers.name, handle: bloggers.handle, niche: bloggers.niche, platform: bloggers.platform, status: bloggers.status })
    .from(bloggers)
    .where(and(eq(bloggers.workspaceId, workspaceId), inArray(bloggers.status, ["new", "message_ready"]), isNotNull(bloggers.email)));
  const sizes = await sizeByBlogger(db, fresh.map((b) => b.id));
  const ranked = fresh
    .map((b) => {
      const s = score(model, { niche: b.niche ?? "не вказано", size: sizes.get(b.id) ?? "unknown", platform: b.platform });
      return { ...b, probability: s.probability, explanation: s.explanation };
    })
    .sort((a, b) => b.probability - a.probability);

  return {
    overall: overall(rows),
    pending: { n: pending, days: maturityDays(settings) },
    dims,
    findings: findings(dims),
    bestSlot: bestSlot(rows),
    model: { trainedOn: model.trainedOn, cvAuc: crossValidatedAuc(labelled) },
    ranked,
  };
}

export type Analytics = Awaited<ReturnType<typeof getAnalytics>>;

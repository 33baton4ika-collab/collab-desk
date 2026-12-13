import { and, desc, eq, inArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import { bloggers, messages } from "@/db/schema";

export async function getQueue(db: DB, workspaceId: string) {
  const rows = await db
    .select({
      id: messages.id, status: messages.status, kind: messages.kind, variant: messages.variant, subject: messages.subject,
      body: messages.body, model: messages.model, reviewReasons: messages.reviewReasons, createdAt: messages.createdAt,
      sendError: messages.sendError, aiPart: messages.aiPart,
      bloggerId: bloggers.id, bloggerName: bloggers.name, niche: bloggers.niche, handle: bloggers.handle, platform: bloggers.platform, isSynthetic: bloggers.isSynthetic,
      profileUrl: bloggers.profileUrl, email: bloggers.email, contactOther: bloggers.contactOther,
    })
    .from(messages)
    .innerJoin(bloggers, eq(messages.bloggerId, bloggers.id))
    .where(and(eq(messages.workspaceId, workspaceId), inArray(messages.status, ["draft", "needs_review", "approved", "failed"])))
    .orderBy(desc(messages.createdAt));
  return {
    review: rows.filter((r) => r.status === "needs_review"),
    drafts: rows.filter((r) => r.status === "draft"),
    approved: rows.filter((r) => r.status === "approved"),
    failed: rows.filter((r) => r.status === "failed"),
  };
}

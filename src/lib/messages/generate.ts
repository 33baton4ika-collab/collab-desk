import { and, count, desc, eq, gte, inArray, notInArray } from "drizzle-orm";
import type { DB } from "@/db/client";
import {
  bloggerStats,
  bloggers,
  messageChecks,
  messages,
  statusHistory,
  templates,
  type WorkspaceSettings,
} from "@/db/schema";
import { AiError, NoAiProvider, type AiProvider, type BloggerFacts } from "@/lib/ai";
import { runRuleChecks, type CheckResult } from "./checks";
import { buildVars, renderTemplate } from "./render";

export const AI_LIMITS = {
  perWorkspacePerDay: Number(process.env.AI_LIMIT_PER_SANDBOX ?? 15),
  globalPerDay: Number(process.env.AI_DAILY_LIMIT ?? 150),
};

/** Models that do not spend the AI quota. */
const NON_AI_MODELS = ["none", "demo-synthetic"];

export type GenerateResult =
  | { ok: true; messageId: string; status: "draft" | "needs_review"; usedAi: boolean; note: string | null }
  | { ok: false; error: string };

function startOfUtcDay(now: Date) {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
}

/** Whether this sandbox and the whole app still have free AI quota today. */
export async function aiQuotaLeft(db: DB, workspaceId: string, now = new Date()) {
  const since = startOfUtcDay(now);
  const aiToday = and(gte(messages.createdAt, since), notInArray(messages.model, NON_AI_MODELS));
  const [[mine], [all]] = await Promise.all([
    db.select({ n: count() }).from(messages).where(and(aiToday, eq(messages.workspaceId, workspaceId))),
    db.select({ n: count() }).from(messages).where(aiToday),
  ]);
  if (mine.n >= AI_LIMITS.perWorkspacePerDay) return { ok: false as const, reason: `ліміт ${AI_LIMITS.perWorkspacePerDay} ШІ-листів на день для цієї пісочниці вичерпано` };
  if (all.n >= AI_LIMITS.globalPerDay) return { ok: false as const, reason: "безкоштовний денний ліміт ШІ для всього демо вичерпано" };
  return { ok: true as const };
}

/**
 * Generate a draft for one blogger: template + AI personal line → rule checks → AI fact-check.
 * Nothing is sent here; the result waits in the approval queue.
 * Any AI failure degrades to the no-AI text with an explanation, never to an error page.
 */
export async function generateDraft(
  db: DB,
  ws: { id: string; settings: WorkspaceSettings },
  bloggerId: string,
  provider: AiProvider,
  opts: { kind?: "initial" | "followup_1" | "followup_2"; variant?: "A" | "B"; now?: Date; random?: () => number } = {},
): Promise<GenerateResult> {
  const kind = opts.kind ?? "initial";
  const now = opts.now ?? new Date();

  const [b] = await db.select().from(bloggers).where(and(eq(bloggers.id, bloggerId), eq(bloggers.workspaceId, ws.id))).limit(1);
  if (!b) return { ok: false, error: "Блогера не знайдено" };
  if (!b.email) return { ok: false, error: "У блогера немає email: спершу додайте контакт" };

  const tpls = await db.select().from(templates).where(and(eq(templates.workspaceId, ws.id), eq(templates.kind, kind), eq(templates.active, true)));
  if (!tpls.length) return { ok: false, error: "Немає активного шаблону для цього типу листа" };
  const variant = opts.variant ?? ((opts.random ?? Math.random)() < 0.5 ? "A" : "B");
  const tpl = tpls.find((t) => t.variant === variant) ?? tpls[0];

  const [stats] = await db
    .select()
    .from(bloggerStats)
    .where(and(eq(bloggerStats.bloggerId, b.id), eq(bloggerStats.status, "ok")))
    .orderBy(desc(bloggerStats.fetchedAt))
    .limit(1);
  const facts: BloggerFacts = {
    name: b.name, handle: b.handle, platform: b.platform, niche: b.niche,
    subscribers: stats?.subscribers ?? null, avgViews: stats?.avgViews ?? null,
    postsPerWeek: stats?.postsPerWeek ?? null, recentTitles: stats?.recentTitles ?? [],
  };

  // --- personal line ---
  let active: AiProvider = provider;
  let note: string | null = null;
  if (provider.usesAi) {
    const quota = await aiQuotaLeft(db, ws.id, now);
    if (!quota.ok) {
      active = new NoAiProvider();
      note = `Лист зібрано без ШІ: ${quota.reason}.`;
    }
  }
  let personal: string;
  try {
    personal = await active.writePersonal(facts);
  } catch (e) {
    console.error("[generate] AI personal line failed", e);
    active = new NoAiProvider();
    personal = await active.writePersonal(facts);
    note = `Лист зібрано без ШІ: ${e instanceof AiError ? e.message : "помилка ШІ"}.`;
  }

  const vars = buildVars(b, personal);
  const subject = renderTemplate(tpl.subject, vars);
  const body = renderTemplate(tpl.body, vars);

  // --- checks ---
  const checks: (CheckResult & { raw?: unknown })[] = runRuleChecks(subject, body, { blogger: b, settings: ws.settings, kind });
  if (active.usesAi) {
    try {
      const claims = await active.factCheck(body, facts);
      const bad = claims.filter((c) => !c.supported);
      checks.push({
        check: "ai_factcheck",
        passed: bad.length === 0,
        detail: bad.length ? bad.map((c) => `${c.claim}: ${c.reason}`).join("; ") : null,
        raw: { claims, model: active.model },
      });
    } catch (e) {
      // the fact-check could not run: a human must read it instead
      checks.push({ check: "ai_factcheck", passed: false, detail: `ШІ-перевірку фактів не вдалося виконати (${e instanceof AiError ? e.message : "помилка"}), прочитайте лист уважно` });
    }
  } else {
    checks.push({ check: "ai_factcheck", passed: true, detail: "не потрібна: текст зібрано з даних картки без ШІ" });
  }

  const failed = checks.filter((c) => !c.passed);
  const status = failed.length ? ("needs_review" as const) : ("draft" as const);

  const messageId = await db.transaction(async (tx) => {
    // a new draft replaces older unsent drafts of the same kind for this blogger
    await tx
      .delete(messages)
      .where(and(eq(messages.bloggerId, b.id), eq(messages.kind, kind), inArray(messages.status, ["draft", "needs_review"])));
    const [m] = await tx
      .insert(messages)
      .values({
        workspaceId: ws.id, bloggerId: b.id, templateId: tpl.id, variant: tpl.variant, kind, subject, body,
        aiPart: personal, model: active.model, status,
        reviewReasons: failed.map((c) => ({ check: c.check, message: c.detail ?? "" })), createdAt: now,
      })
      .returning({ id: messages.id });
    await tx.insert(messageChecks).values(checks.map((c) => ({ messageId: m.id, check: c.check, passed: c.passed, detail: c.detail, raw: c.raw ?? null, at: now })));
    if (b.status === "new") {
      await tx.update(bloggers).set({ status: "message_ready", updatedAt: now }).where(eq(bloggers.id, b.id));
      await tx.insert(statusHistory).values({ bloggerId: b.id, fromStatus: "new", toStatus: "message_ready", actor: "system", at: now });
    }
    return m.id;
  });

  return { ok: true, messageId, status, usedAi: active.usesAi, note };
}

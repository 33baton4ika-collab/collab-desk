/**
 * Build docs/ai-review-log.md: real AI drafts (free Gemini) run through the same checks as the app,
 * on an in-memory copy of the demo. Half of the bloggers have no stats, which tempts the model to invent.
 *   GEMINI_API_KEY=… AI_LIMIT_PER_SANDBOX=1000 AI_DAILY_LIMIT=1000 npx tsx scripts/ai-review-log.ts
 */
import "dotenv/config";
import { writeFileSync } from "node:fs";
import { and, eq, isNotNull } from "drizzle-orm";
import { migrateDb, openDb } from "../src/db/client";
import { bloggerStats, bloggers, messageChecks, messages, workspaces } from "../src/db/schema";
import { GeminiProvider } from "../src/lib/ai/gemini";
import { generateDraft } from "../src/lib/messages/generate";
import { createDemoSandbox } from "../src/lib/workspace";

const N = Number(process.env.N ?? 30);

async function main() {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new Error("GEMINI_API_KEY is required");
  const db = await openDb("memory://");
  await migrateDb(db, "memory://");
  const r = await createDemoSandbox(db);
  if (!r.ok) throw new Error("sandbox");
  const [ws] = await db.select().from(workspaces).where(eq(workspaces.id, r.id));
  const targets = await db.select().from(bloggers).where(and(eq(bloggers.workspaceId, ws.id), isNotNull(bloggers.email))).limit(N);
  const ai = new GeminiProvider(key, process.env.GEMINI_MODEL || undefined);

  const rows: { niche: string; withStats: boolean; personal: string; failed: { check: string; detail: string }[]; usedAi: boolean }[] = [];
  for (const [i, b] of targets.entries()) {
    const withStats = i % 2 === 0;
    if (!withStats) await db.delete(bloggerStats).where(eq(bloggerStats.bloggerId, b.id));
    const g = await generateDraft(db, ws, b.id, ai, { kind: "followup_1" });
    if (!g.ok) continue;
    const [m] = await db.select().from(messages).where(eq(messages.id, g.messageId));
    const failed = (await db.select().from(messageChecks).where(and(eq(messageChecks.messageId, m.id), eq(messageChecks.passed, false))))
      .map((c) => ({ check: c.check, detail: c.detail ?? "" }));
    rows.push({ niche: b.niche ?? "—", withStats, personal: m.aiPart ?? "", failed, usedAi: g.usedAi });
    process.stdout.write(`${i + 1}/${targets.length} ${g.usedAi ? "ai" : "NO-AI"} ${failed.map((f) => f.check).join(",") || "ok"}\n`);
    await new Promise((res) => setTimeout(res, Number(process.env.PAUSE_MS ?? 15000))); // stay under the free-tier per-minute limit
  }

  const ai_rows = rows.filter((r) => r.usedAi);
  const caught = ai_rows.filter((r) => r.failed.length);
  const byCheck = new Map<string, number>();
  for (const r of caught) for (const f of r.failed) byCheck.set(f.check, (byCheck.get(f.check) ?? 0) + 1);
  const md = [
    "# AI review log",
    "",
    `Generated ${new Date().toISOString().slice(0, 10)} with \`${ai.model}\` (free Gemini tier) on a copy of the synthetic demo.`,
    `Every draft went through the same checks as in the app: five rule checks plus a second AI pass that lists claims about the blogger not supported by the data.`,
    "",
    `- Drafts written by AI: **${ai_rows.length}** (half of the bloggers had no stats at all)`,
    `- Caught by at least one check: **${caught.length}** (${ai_rows.length ? Math.round((caught.length / ai_rows.length) * 100) : 0}%)`,
    ...[...byCheck.entries()].map(([k, v]) => `- \`${k}\`: ${v}`),
    "",
    "| # | Niche | Stats? | AI-written line | Caught by | Reason |",
    "|---|---|---|---|---|---|",
    ...caught.map((r, i) => `| ${i + 1} | ${r.niche} | ${r.withStats ? "yes" : "no"} | ${r.personal.replace(/\|/g, "\\|").replace(/\n/g, " ")} | ${r.failed.map((f) => `\`${f.check}\``).join(", ")} | ${r.failed.map((f) => f.detail.replace(/\|/g, "\\|")).join("; ")} |`),
    "",
  ].join("\n");
  writeFileSync("docs/ai-review-log.md", md);
  console.log(`\nWrote docs/ai-review-log.md: ${caught.length} of ${ai_rows.length} AI drafts caught.`);
  process.exit(0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});

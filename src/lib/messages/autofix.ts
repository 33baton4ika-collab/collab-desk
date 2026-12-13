import type { ReviewReason } from "@/db/schema";
import { DEMO_BRAND } from "@/lib/demo/content";
import { CHECK_INFO } from "./check-info";
import { runRuleChecks, type CheckContext } from "./checks";
import { firstName, nicheLabel } from "./render";

/**
 * When a check flags a letter, the person should not have to edit it by hand.
 * This proposes a corrected letter: what was found, what was changed, and the result,
 * which must then pass every rule check again. If a problem cannot be fixed safely
 * (a letter too short, a fact-check that never ran), there is no fix and the letter
 * is offered for rewriting instead.
 */

export type FixChange = { label: string; found: string; before: string; after: string | null };
export type Fix = { subject: string; body: string; changes: FixChange[] };

type Input = {
  subject: string;
  body: string;
  reasons: ReviewReason[];
  aiPart: string | null;
  ctx: CheckContext;
  brand?: string;
};

const SENTENCE = /[^.!?…\n]+[.!?…]*/gu;

function sentences(text: string): string[] {
  return (text.match(SENTENCE) ?? []).map((s) => s.trim()).filter(Boolean);
}

function tidy(text: string): string {
  return text
    .split("\n")
    .map((l) => l.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.!?])/g, "$1").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[’ʼ`]/g, "'");
const stems = (s: string) =>
  new Set((norm(s).match(/[\p{L}\d-]{4,}/gu) ?? []).filter((w) => !["згадано", "листі", "даних", "блогера", "блогер", "такого", "немає"].includes(w)).map((w) => w.slice(0, 5)));

class Draft {
  changes: FixChange[] = [];
  constructor(public subject: string, public body: string) {}

  dropSentence(s: string, label: string, found: string) {
    if (!this.body.includes(s)) return false;
    this.body = tidy(this.body.replace(s, ""));
    this.changes.push({ label, found, before: s, after: null });
    return true;
  }

  replaceAll(from: RegExp, to: string, label: string, found: string) {
    let hit: string | null = null;
    const swap = (t: string) => t.replace(from, (m) => ((hit ??= m), to));
    this.subject = swap(this.subject);
    this.body = swap(this.body);
    if (hit) this.changes.push({ label, found, before: hit, after: to });
    return !!hit;
  }
}

/** The part of a fact-check reason that names the claim: "згадано ролик про Японію: у даних…" → "ролик про Японію". */
function claimOf(detail: string): string {
  return detail.split(/:\s|,\s+а\s+(?:в|у)\s/u)[0].replace(/^згадано\s+/u, "");
}

export function proposeFix({ subject, body, reasons, aiPart, ctx, brand = process.env.BRAND_NAME || DEMO_BRAND }: Input): Fix | null {
  if (reasons.length === 0) return null;
  const d = new Draft(subject, body);
  const name = firstName(ctx.blogger.name);
  const handle = ctx.blogger.handle.replace(/^@/, "");
  const niche = nicheLabel(ctx.blogger.niche);

  for (const r of reasons) {
    const label = CHECK_INFO[r.check].label;
    const found = r.message;
    switch (r.check) {
      case "name_match": {
        const greet = r.message.match(/звертання «([^»]+)»/u);
        const other = r.message.match(/ім'я «([^»]+)»/u);
        const nick = r.message.match(/нік (@[\w.]+)/u);
        if (greet) d.replaceAll(new RegExp(`(?<![\\p{L}])${escape(greet[1])}(?![\\p{L}])`, "gu"), name, label, found);
        else if (nick) d.replaceAll(new RegExp(escape(nick[1]), "g"), `@${handle}`, label, found);
        else if (other) {
          const s = sentences(d.body).find((x) => x.includes(other[1].slice(0, Math.max(3, other[1].length - 2))));
          if (s) d.dropSentence(s, label, found);
        }
        break;
      }
      case "niche_match": {
        const wrong = r.message.match(/ніша «([^»]+)»/u)?.[1];
        if (wrong && niche) d.replaceAll(new RegExp(`«?${escape(wrong)}»?`, "giu"), `«${niche}»`, label, found);
        break;
      }
      case "placeholders": {
        const values: Record<string, string> = { name, name_short: name, "ім'я": name, handle: `@${handle}`, niche, "ніша": niche, brand, "бренд": brand };
        for (const token of new Set(`${d.subject}\n${d.body}`.match(/\{[^{}\n]{0,40}\}|\[[^\]\n]{1,20}\]|<(?:name|niche|brand)>/gu) ?? [])) {
          const key = norm(token.slice(1, -1)).trim();
          const value = values[key];
          if (value) d.replaceAll(new RegExp(escape(token), "g"), value, label, found);
          else {
            const s = sentences(d.body).find((x) => x.includes(token));
            if (s) d.dropSentence(s, label, found);
          }
        }
        break;
      }
      case "stoplist": {
        for (const s of sentences(d.body)) {
          if (ctx.settings.stoplist.some((p) => p.trim() && norm(s).includes(norm(p.trim())))) d.dropSentence(s, label, found);
        }
        break;
      }
      case "ai_factcheck": {
        if (/не вдалося виконати/u.test(r.message)) return null; // nobody checked the facts: a person must read it
        const claim = stems(claimOf(r.message));
        const pool = sentences(aiPart && d.body.includes(aiPart.trim().slice(0, 40)) ? aiPart : d.body);
        const bad = pool.filter((s) => [...stems(s)].some((w) => claim.has(w)));
        for (const s of bad) d.dropSentence(s, label, found);
        break;
      }
      case "length": {
        // the usual cause: the AI repeated itself. Drop repeats, then the AI's extra sentences, until it fits.
        const seen = new Set<string>();
        for (const s of sentences(d.body)) {
          if (seen.has(s)) d.body = tidy(d.body.replace(new RegExp(`\\s*${escape(s)}`), ""));
          seen.add(s);
        }
        if (d.body.length <= ctx.settings.maxLength && d.body.length < body.length) {
          d.changes.push({ label, found, before: `${body.length} символів`, after: `${d.body.length} символів: прибрано повтори` });
        }
        break;
      }
    }
  }

  // every rule check must pass now; the fact-check counts as fixed when the claim is gone
  const still = runRuleChecks(d.subject, d.body, ctx).filter((c) => !c.passed);
  if (still.length || d.changes.length === 0) return null;
  const factFixed = reasons.every((r) => r.check !== "ai_factcheck" || d.changes.some((c) => c.label === CHECK_INFO.ai_factcheck.label));
  if (!factFixed) return null;
  return { subject: d.subject, body: d.body, changes: d.changes };
}

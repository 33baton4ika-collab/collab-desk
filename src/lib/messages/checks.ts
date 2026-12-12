import type { ReviewReason } from "@/db/schema";
import { FIRST_NAMES, NICHES } from "@/lib/demo/content";
import { firstName, nicheLabel } from "./render";

/**
 * Deterministic checks run on every generated message before a human sees it.
 * Each returns a readable reason in Ukrainian, so the review queue explains itself.
 */

export type CheckName = ReviewReason["check"];
export type CheckResult = { check: CheckName; passed: boolean; detail: string | null };

export type CheckContext = {
  blogger: { name: string; handle: string; niche: string | null };
  settings: { stoplist: string[]; minLength: number; maxLength: number };
  /** Follow-ups are short by design, so the minimum applies to first messages only. */
  kind?: "initial" | "followup_1" | "followup_2";
};

export const FOLLOWUP_MIN_LENGTH = 80;

const norm = (s: string) => s.normalize("NFC").toLowerCase().replace(/[’ʼ`]/g, "'");

// Salutation at the start of a line: "Вітаю, Олено!", "Привіт, Max", "Добрий день, Ірино."
const GREETING = /^(?:вітаю|привіт|добрий день|доброго дня|здрастуйте|hi|hello|hey|dear)\s*,\s*@?([\p{L}\w'’ʼ.-]+)/imu;

/** Ukrainian vocative and short forms still count as the same name: Олена/Олено, Ірина/Ірино. */
function sameName(a: string, b: string): boolean {
  const x = norm(a);
  const y = norm(b);
  if (x === y) return true;
  const stem = (s: string) => s.replace(/[аяоеєуюіиь]$/u, "");
  return stem(x).length >= 3 && stem(x) === stem(y);
}

const KNOWN_FIRST_NAMES = FIRST_NAMES.map(([n]) => n);

/** Is `word` the name or one of its case forms? Олена → Олени, Олені; Максим → Максимом. */
function isFormOf(word: string, name: string): boolean {
  const w = norm(word);
  const stem = norm(name).replace(/[аяоеєуюіиь]$/u, "");
  return w.startsWith(stem) && w.length - stem.length <= 3;
}

export function checkName(text: string, ctx: CheckContext): CheckResult {
  const expected = firstName(ctx.blogger.name);
  const handle = ctx.blogger.handle.replace(/^@/, "");
  const m = text.match(GREETING);
  if (m) {
    const used = m[1];
    if (!sameName(used, expected) && norm(used) !== norm(handle)) {
      return { check: "name_match", passed: false, detail: `звертання «${used}», а в картці «${expected}»` };
    }
  }
  // another person's name anywhere in the text is a classic copy-paste / AI mix-up.
  // Word by word: a form of the blogger's own name (Вікторія, Вікторії) is never "another name",
  // even though it starts with another name (Віктор).
  for (const word of text.match(/\p{Lu}[\p{L}'’ʼ-]+/gu) ?? []) {
    if (isFormOf(word, expected)) continue;
    const other = KNOWN_FIRST_NAMES.find((n) => !sameName(n, expected) && isFormOf(word, n));
    if (other) return { check: "name_match", passed: false, detail: `у листі згадано ім'я «${other}», а блогера звати «${expected}»` };
  }
  // a handle that looks like ours but isn't
  for (const h of text.match(/(?<![\w.])@[\w.]{2,}/g) ?? []) {
    if (norm(h.slice(1)) !== norm(handle)) {
      return { check: "name_match", passed: false, detail: `у листі нік ${h}, а в картці @${handle}` };
    }
  }
  return { check: "name_match", passed: true, detail: null };
}

export function checkNiche(text: string, ctx: CheckContext): CheckResult {
  const own = ctx.blogger.niche;
  const t = norm(text);
  const wrong = NICHES.filter((n) => n.key !== own).find((n) => new RegExp(`ніш[аіиу]\\s+«?${norm(n.label)}`, "u").test(t));
  if (wrong) {
    return { check: "niche_match", passed: false, detail: `у листі ніша «${wrong.label}», а в картці «${nicheLabel(own) || "не вказано"}»` };
  }
  return { check: "niche_match", passed: true, detail: null };
}

export function checkPlaceholders(text: string): CheckResult {
  const found = text.match(/\{[^{}\n]{0,40}\}|\[(?:name|ім'я|имя|нік|niche|ніша|brand|бренд)\]|<(?:name|niche|brand)>|\{\{|\}\}/giu);
  return found
    ? { check: "placeholders", passed: false, detail: `залишився незаповнений плейсхолдер ${[...new Set(found)].join(", ")}` }
    : { check: "placeholders", passed: true, detail: null };
}

export function checkLength(text: string, ctx: CheckContext): CheckResult {
  const n = text.length;
  const { maxLength } = ctx.settings;
  const minLength = ctx.kind && ctx.kind !== "initial" ? FOLLOWUP_MIN_LENGTH : ctx.settings.minLength;
  if (n > maxLength) return { check: "length", passed: false, detail: `лист задовгий: ${n} символів, максимум ${maxLength}` };
  if (n < minLength) return { check: "length", passed: false, detail: `лист закороткий: ${n} символів, мінімум ${minLength}` };
  return { check: "length", passed: true, detail: null };
}

export function checkStoplist(text: string, ctx: CheckContext): CheckResult {
  const t = norm(text);
  const hits = ctx.settings.stoplist.filter((p) => p.trim() && t.includes(norm(p.trim())));
  return hits.length
    ? { check: "stoplist", passed: false, detail: `знайдено фрази зі стоп-листа: ${hits.map((h) => `«${h}»`).join(", ")}` }
    : { check: "stoplist", passed: true, detail: null };
}

export function runRuleChecks(subject: string, body: string, ctx: CheckContext): CheckResult[] {
  const all = `${subject}\n${body}`;
  return [checkName(all, ctx), checkNiche(all, ctx), checkPlaceholders(all), checkLength(body, ctx), checkStoplist(all, ctx)];
}

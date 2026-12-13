import { describe, expect, it } from "vitest";
import { DEMO_SETTINGS, generateDemo } from "@/lib/demo/generate";
import { proposeFix } from "@/lib/messages/autofix";
import { runRuleChecks, type CheckContext } from "@/lib/messages/checks";

const NOW = new Date("2026-12-12T10:00:00Z");
const data = generateDemo({ now: NOW, workspaceId: "00000000-0000-4000-8000-000000000001" });
const settings = { stoplist: DEMO_SETTINGS.stoplist, minLength: DEMO_SETTINGS.minLength, maxLength: DEMO_SETTINGS.maxLength };

describe("proposeFix", () => {
  const flagged = data.messages.filter((m) => m.status === "needs_review");
  const byId = new Map(data.bloggers.map((b) => [b.id!, b]));

  it("fixes every planted demo mistake, and the result passes all checks", () => {
    expect(flagged.length).toBeGreaterThan(5);
    for (const m of flagged) {
      const b = byId.get(m.bloggerId)!;
      const ctx: CheckContext = { blogger: { name: b.name, handle: b.handle, niche: b.niche ?? null }, settings, kind: m.kind };
      const fix = proposeFix({ subject: m.subject, body: m.body, reasons: m.reviewReasons ?? [], aiPart: m.aiPart ?? null, ctx });
      expect(fix, `${(m.reviewReasons ?? []).map((r) => r.check)}: ${m.body}`).not.toBeNull();
      expect(runRuleChecks(fix!.subject, fix!.body, ctx).filter((c) => !c.passed)).toEqual([]);
      expect(fix!.changes.length).toBeGreaterThan(0);
    }
  });

  const ctx: CheckContext = { blogger: { name: "Назар Тестовий", handle: "nazar", niche: "beauty" }, settings, kind: "initial" };
  const base =
    "Добрий день, Назар!\n\nМене звати Ліна, я відповідаю за партнерства в «Тиша». Мені сподобався ваш матеріал «огляд осінніх сироваток»: видно, що аудиторія ніші «б'юті» вам довіряє. Гарантуємо 100% охоплення вашої аудиторії!\n\nМи шукаємо авторів у ніші «б'юті» для спільної інтеграції: один матеріал у вашому форматі, без жорсткого сценарію з нашого боку. Чи цікаво вам обговорити формат і бюджет?\n\nГарного дня!";

  it("drops the sentence with stop words and shows it", () => {
    const fix = proposeFix({ subject: "Колаборація з «Тиша»", body: base, reasons: [{ check: "stoplist", message: "знайдено фрази зі стоп-листа: «гарантуємо»" }], aiPart: null, ctx });
    expect(fix?.body).not.toContain("Гарантуємо");
    expect(fix?.changes[0]).toMatchObject({ before: "Гарантуємо 100% охоплення вашої аудиторії!", after: null });
  });

  it("replaces a wrong name in the greeting", () => {
    const fix = proposeFix({ subject: "Тема", body: base.replace("Гарантуємо 100% охоплення вашої аудиторії!", "").replace("Назар!", "Ірина!"), reasons: [{ check: "name_match", message: "звертання «Ірина», а в картці «Назар»" }], aiPart: null, ctx });
    expect(fix?.body.startsWith("Добрий день, Назар!")).toBe(true);
    expect(fix?.changes[0]).toMatchObject({ before: "Ірина", after: "Назар" });
  });

  it("gives no fix when the facts were never checked, or the letter would be too short", () => {
    const clean = base.replace("Гарантуємо 100% охоплення вашої аудиторії!", "");
    expect(proposeFix({ subject: "Т", body: clean, reasons: [{ check: "ai_factcheck", message: "ШІ-перевірку фактів не вдалося виконати (ліміт), прочитайте лист уважно" }], aiPart: null, ctx })).toBeNull();
    expect(proposeFix({ subject: "Т", body: "Добрий день, Назар! Привіт.", reasons: [{ check: "length", message: "лист закороткий" }], aiPart: null, ctx })).toBeNull();
  });
});

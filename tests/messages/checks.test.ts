import { describe, expect, it } from "vitest";
import { checkLength, checkName, checkNiche, checkPlaceholders, checkStoplist, runRuleChecks, type CheckContext } from "@/lib/messages/checks";
import { buildVars, renderTemplate } from "@/lib/messages/render";

const ctx: CheckContext = {
  blogger: { name: "Олена Тестова", handle: "olena_cooks", niche: "food" },
  settings: { stoplist: ["гарантуємо", "100% охоплення"], minLength: 50, maxLength: 400 },
};

describe("renderTemplate", () => {
  it("fills variables and leaves unknown placeholders for the check to catch", () => {
    const vars = buildVars({ name: "Олена Тестова", handle: "olena_cooks", niche: "food" }, "Ваш рецепт борщу чудовий.", "«Тиша»");
    expect(renderTemplate("Вітаю, {name}! {personal} Ніша «{niche}». {oops}", vars)).toBe(
      "Вітаю, Олена! Ваш рецепт борщу чудовий. Ніша «їжа». {oops}",
    );
  });
});

describe("checkName", () => {
  it.each(["Вітаю, Олена!", "Вітаю, Олено!", "Привіт, @olena_cooks", "Добрий день! Пишу щодо колаборації."])("passes: %s", (t) =>
    expect(checkName(t, ctx).passed).toBe(true),
  );
  it("catches a wrong name in the greeting", () => {
    expect(checkName("Вітаю, Ірина! Пишу вам…", ctx)).toEqual({ check: "name_match", passed: false, detail: "звертання «Ірина», а в картці «Олена»" });
  });
  it("catches another person's name inside the text", () => {
    expect(checkName("Вітаю, Олена! Як ми обговорювали з Максимом, ...", ctx).passed).toBe(false);
  });
  it("does not confuse a name with a longer name that starts the same way", () => {
    const vika = { ...ctx, blogger: { ...ctx.blogger, name: "Вікторія Вигадана" } };
    expect(checkName("Вітаю, Вікторія! Пишу Вікторії щодо співпраці.", vika).passed).toBe(true);
    expect(checkName("Вітаю, Вікторія! Як казав Віктор, ...", vika).passed).toBe(false);
  });
  it("catches a wrong handle but ignores email addresses", () => {
    expect(checkName("Бачила ваш канал @olena_bakes", ctx).passed).toBe(false);
    expect(checkName("Пишіть на anna@example.com", ctx).passed).toBe(true);
  });
});

describe("checkNiche", () => {
  it("passes the blogger's own niche", () => expect(checkNiche("ніша «їжа» нам близька", ctx).passed).toBe(true));
  it("catches a different niche", () => {
    expect(checkNiche("ніша «технології» нам близька", ctx).detail).toBe("у листі ніша «технології», а в картці «їжа»");
  });
});

describe("checkPlaceholders", () => {
  it.each(["Вітаю, {name}!", "Вітаю, [name]!", "Чекаємо, {name_short}", "Hi <name>", "{{personal}}"])("catches %s", (t) =>
    expect(checkPlaceholders(t).passed).toBe(false),
  );
  it("passes clean text", () => expect(checkPlaceholders("Вітаю, Олена!").passed).toBe(true));
});

describe("checkLength / checkStoplist", () => {
  it("enforces both bounds", () => {
    expect(checkLength("коротко", ctx).detail).toContain("закороткий");
    expect(checkLength("а".repeat(401), ctx).detail).toContain("задовгий");
    expect(checkLength("а".repeat(100), ctx).passed).toBe(true);
  });
  it("uses a lower minimum for short follow-ups", () => {
    const strict = { ...ctx, settings: { ...ctx.settings, minLength: 250 } };
    expect(checkLength("а".repeat(120), strict).passed).toBe(false);
    expect(checkLength("а".repeat(120), { ...strict, kind: "followup_1" }).passed).toBe(true);
  });
  it("finds stoplist phrases case-insensitively", () => {
    expect(checkStoplist("ГАРАНТУЄМО результат і 100% охоплення", ctx).detail).toBe("знайдено фрази зі стоп-листа: «гарантуємо», «100% охоплення»");
  });
});

describe("runRuleChecks", () => {
  it("returns all five checks for a good message", () => {
    const body = "Вітаю, Олена! Мене звати Аня, я з бренду «Тиша». Ніша «їжа» нам близька, хочемо запропонувати інтеграцію.";
    const r = runRuleChecks("Колаборація", body, ctx);
    expect(r.map((c) => c.check)).toEqual(["name_match", "niche_match", "placeholders", "length", "stoplist"]);
    expect(r.every((c) => c.passed)).toBe(true);
  });
});

describe("demo data vs the real checks", () => {
  it("the real checks catch every rule-detectable mistake planted in the demo, and pass the clean drafts", async () => {
    const { generateDemo, DEMO_SETTINGS } = await import("@/lib/demo/generate");
    const d = generateDemo({ now: new Date("2026-12-12T10:00:00Z"), workspaceId: "w" });
    const byId = new Map(d.bloggers.map((b) => [b.id, b]));
    for (const m of d.messages.filter((x) => x.status === "draft" || x.status === "needs_review")) {
      const b = byId.get(m.bloggerId)!;
      const failed = runRuleChecks(m.subject, m.body, { blogger: { name: b.name, handle: b.handle, niche: b.niche ?? null }, settings: DEMO_SETTINGS })
        .filter((c) => !c.passed)
        .map((c) => c.check);
      const planted = (m.reviewReasons ?? []).map((r) => r.check).filter((c) => c !== "ai_factcheck");
      expect(failed.sort()).toEqual(planted.sort());
    }
  });
});

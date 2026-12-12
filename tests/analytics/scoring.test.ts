import { describe, expect, it } from "vitest";
import { auc, crossValidatedAuc, score, train } from "@/lib/analytics/scoring";
import { Rng } from "@/lib/demo/rng";

/** Synthetic data where micro-bloggers reply far more often. */
function data() {
  const rng = new Rng(7); // pseudo-random: a periodic pattern would line up with the CV folds
  const rows = [];
  for (let i = 0; i < 200; i++) {
    const size = rng.chance(0.5) ? "micro" : "macro";
    const niche = rng.chance(0.3) ? "tech" : "food";
    const replied = rng.chance(size === "micro" ? 0.6 : 0.1);
    rows.push({ features: { niche, size, platform: "telegram" }, replied });
  }
  return rows;
}

describe("scoring model", () => {
  const m = train(data());

  it("learns the planted effect and explains it in words", () => {
    const micro = score(m, { niche: "food", size: "micro", platform: "telegram" });
    const macro = score(m, { niche: "food", size: "macro", platform: "telegram" });
    expect(micro.probability).toBeGreaterThan(macro.probability + 0.3);
    expect(micro.explanation[0]).toMatchObject({ feature: "аудиторія 10–50k" });
    expect(micro.explanation[0].effect).toBeGreaterThan(0);
    expect(macro.explanation[0].effect).toBeLessThan(0);
  });

  it("handles unseen categories without crashing (weight 0)", () => {
    expect(score(m, { niche: "space", size: "unknown", platform: "tiktok" }).probability).toBeGreaterThan(0);
  });

  it("regularisation pulls tiny groups toward the average", () => {
    const tiny = [...data(), { features: { niche: "rare", size: "micro", platform: "telegram" }, replied: true }];
    const mm = train(tiny);
    expect(Math.abs(mm.weights.get("niche=rare")!)).toBeLessThan(1);
  });

  it("auc: 1 for perfect ranking, 0.5 for random", () => {
    expect(auc([{ p: 0.9, y: true }, { p: 0.1, y: false }])).toBe(1);
    expect(auc([{ p: 0.5, y: true }, { p: 0.5, y: false }])).toBe(0.5);
  });

  it("cross-validation shows real signal on data with signal", () => {
    expect(crossValidatedAuc(data())).toBeGreaterThan(0.75);
  });
});

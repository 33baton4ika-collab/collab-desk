import { NICHES, SIZE_BUCKETS } from "@/lib/demo/content";
import { PLATFORM_LABEL } from "@/lib/format";
import type { OutreachRow } from "./dataset";

/**
 * "Whom to write first": L2-regularised logistic regression on the blogger's OWN properties
 * (niche, audience size, platform). Send day/time and template are not properties of the blogger,
 * so they are a separate recommendation, not part of the score.
 *
 * Explainable by construction: each feature adds a number to the log-odds, and we show those numbers.
 */

export type Features = { niche: string; size: string; platform: string };
type FeatureName = `${"niche" | "size" | "platform"}=${string}`;

export const FEATURE_LABEL = (f: FeatureName): string => {
  const [kind, value] = f.split("=") as ["niche" | "size" | "platform", string];
  if (kind === "niche") return `ніша ${NICHES.find((n) => n.key === value)?.label ?? value}`;
  if (kind === "size") return `аудиторія ${SIZE_BUCKETS.find((b) => b.key === value)?.label ?? "невідома"}`;
  return PLATFORM_LABEL[value as keyof typeof PLATFORM_LABEL] ?? value;
};

const names = (f: Features): FeatureName[] => [`niche=${f.niche}`, `size=${f.size}`, `platform=${f.platform}`];
const sigmoid = (x: number) => 1 / (1 + Math.exp(-x));

export type Model = {
  intercept: number;
  weights: Map<FeatureName, number>;
  /** average contribution of each feature family in the training data, used to centre explanations */
  baseline: number;
  trainedOn: { n: number; replies: number };
};

export function train(rows: { features: Features; replied: boolean }[], { lambda = 1, iterations = 3000, lr = 0.3 } = {}): Model {
  const vocab = [...new Set(rows.flatMap((r) => names(r.features)))];
  const idx = new Map(vocab.map((f, i) => [f, i]));
  const X = rows.map((r) => names(r.features).map((f) => idx.get(f)!));
  const y: number[] = rows.map((r) => (r.replied ? 1 : 0));
  const positives = y.reduce((a, c) => a + c, 0);
  const w = new Array(vocab.length).fill(0);
  const n = rows.length || 1;
  let b = Math.log((positives + 0.5) / (n - positives + 0.5)); // start at the base rate

  // plain batch gradient descent: tiny data, no dependencies, deterministic
  for (let it = 0; it < iterations; it++) {
    const gw = new Array(vocab.length).fill(0);
    let gb = 0;
    for (let i = 0; i < X.length; i++) {
      const z = b + X[i].reduce((s, j) => s + w[j], 0);
      const err = sigmoid(z) - y[i];
      gb += err;
      for (const j of X[i]) gw[j] += err;
    }
    b -= (lr * gb) / n;
    for (let j = 0; j < w.length; j++) w[j] -= lr * (gw[j] / n + (lambda * w[j]) / n);
  }

  const weights = new Map(vocab.map((f, i) => [f, w[i]] as [FeatureName, number]));
  const baseline = X.reduce((s, xi) => s + xi.reduce((a, j) => a + w[j], 0), 0) / n;
  return { intercept: b, weights, baseline, trainedOn: { n: rows.length, replies: y.filter(Boolean).length } };
}

export type Explanation = { feature: string; effect: number }; // effect on log-odds vs an average blogger

export function score(model: Model, f: Features): { probability: number; explanation: Explanation[] } {
  const fs = names(f);
  const z = model.intercept + fs.reduce((s, x) => s + (model.weights.get(x) ?? 0), 0);
  // centre each family by its mean weight, so "+" means "better than a typical blogger"
  const explanation = fs
    .map((x) => ({ feature: FEATURE_LABEL(x), effect: (model.weights.get(x) ?? 0) - familyMean(model, x) }))
    .sort((a, b) => Math.abs(b.effect) - Math.abs(a.effect));
  return { probability: sigmoid(z), explanation };
}

function familyMean(model: Model, f: FeatureName): number {
  const fam = f.split("=")[0];
  const ws = [...model.weights.entries()].filter(([k]) => k.startsWith(`${fam}=`)).map(([, v]) => v);
  return ws.length ? ws.reduce((a, c) => a + c, 0) / ws.length : 0;
}

/** Area under the ROC curve: probability that a random replier is ranked above a random non-replier. */
export function auc(scores: { p: number; y: boolean }[]): number {
  const pos = scores.filter((s) => s.y);
  const neg = scores.filter((s) => !s.y);
  if (!pos.length || !neg.length) return 0.5;
  let wins = 0;
  for (const a of pos) for (const b of neg) wins += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
  return wins / (pos.length * neg.length);
}

/** k-fold cross-validated AUC: how well the score ranks bloggers it has NOT seen. Deterministic folds. */
export function crossValidatedAuc(rows: { features: Features; replied: boolean }[], k = 5): number {
  if (rows.length < k * 4) return 0.5;
  const preds: { p: number; y: boolean }[] = [];
  for (let fold = 0; fold < k; fold++) {
    const trainRows = rows.filter((_, i) => i % k !== fold);
    const test = rows.filter((_, i) => i % k === fold);
    const m = train(trainRows);
    for (const r of test) preds.push({ p: score(m, r.features).probability, y: r.replied });
  }
  return auc(preds);
}

export function featuresOf(r: Pick<OutreachRow, "niche" | "size" | "platform">): Features {
  return { niche: r.niche, size: r.size, platform: r.platform };
}

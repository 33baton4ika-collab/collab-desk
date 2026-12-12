/**
 * Small, dependency-free statistics for "who replies".
 * Everything here is deliberately conservative: with outreach data, samples are small and
 * many slices are compared at once, so false "patterns" are the default outcome.
 */

/** Below this many sends a slice is shown, but no conclusion is drawn from it. */
export const MIN_N = 20;

/** Wilson score interval for a proportion (better than ±1.96·SE for small n and rates near 0/1). */
export function wilson(successes: number, n: number, z = 1.96): { rate: number; low: number; high: number } {
  if (n === 0) return { rate: 0, low: 0, high: 1 };
  const p = successes / n;
  const z2 = z * z;
  const denom = 1 + z2 / n;
  const center = (p + z2 / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n))) / denom;
  return { rate: p, low: Math.max(0, center - half), high: Math.min(1, center + half) };
}

/** Standard normal CDF (Abramowitz–Stegun 7.1.26, |error| < 1.5e-7). */
export function normCdf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x) / Math.SQRT2);
  const y = 1 - (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) * Math.exp(-(x * x) / 2);
  return x >= 0 ? (1 + y) / 2 : (1 - y) / 2;
}

/** Two-sided two-proportion z-test (pooled). Returns the difference a − b and its p-value. */
export function twoProportionTest(ra: number, na: number, rb: number, nb: number): { diff: number; p: number } {
  if (na === 0 || nb === 0) return { diff: 0, p: 1 };
  const pa = ra / na;
  const pb = rb / nb;
  const pooled = (ra + rb) / (na + nb);
  const se = Math.sqrt(pooled * (1 - pooled) * (1 / na + 1 / nb));
  if (se === 0) return { diff: pa - pb, p: 1 };
  const z = (pa - pb) / se;
  return { diff: pa - pb, p: 2 * (1 - normCdf(Math.abs(z))) };
}

/**
 * Benjamini–Hochberg: which of many tests survive a false discovery rate of q.
 * Returns a boolean per input p-value, in the input order.
 */
export function benjaminiHochberg(pValues: number[], q = 0.1): boolean[] {
  const m = pValues.length;
  const order = pValues.map((p, i) => ({ p, i })).sort((a, b) => a.p - b.p);
  let cutoff = -1;
  order.forEach(({ p }, k) => {
    if (p <= ((k + 1) / m) * q) cutoff = k;
  });
  const keep = new Array<boolean>(m).fill(false);
  for (let k = 0; k <= cutoff; k++) keep[order[k].i] = true;
  return keep;
}

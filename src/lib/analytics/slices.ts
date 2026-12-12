import { NICHES, SIZE_BUCKETS } from "@/lib/demo/content";
import { PLATFORM_LABEL } from "@/lib/format";
import type { OutreachRow } from "./dataset";
import { MIN_N, benjaminiHochberg, twoProportionTest, wilson } from "./stats";

export type SliceRow = {
  key: string;
  label: string;
  n: number;
  replies: number;
  rate: number;
  low: number;
  high: number;
  /** n ≥ MIN_N: enough data to say anything */
  enough: boolean;
  /** compared with everyone else: difference in reply rate and its p-value */
  diff: number;
  p: number;
};

export type Dimension = { key: DimensionKey; title: string; rows: SliceRow[] };
export type DimensionKey = "size" | "niche" | "platform" | "variant" | "weekday" | "daypart";

export const WEEKDAYS = ["Понеділок", "Вівторок", "Середа", "Четвер", "П’ятниця", "Субота", "Неділя"];
export const DAYPARTS = [
  { key: "morning", label: "Ранок (8–11)", test: (h: number) => h >= 6 && h < 12 },
  { key: "day", label: "День (12–16)", test: (h: number) => h >= 12 && h < 17 },
  { key: "evening", label: "Вечір (17+)", test: (h: number) => h >= 17 || h < 6 },
];

const DIMENSIONS: { key: DimensionKey; title: string; of: (r: OutreachRow) => string; label: (k: string) => string; order?: string[] }[] = [
  {
    key: "size", title: "Розмір аудиторії", of: (r) => r.size,
    label: (k) => SIZE_BUCKETS.find((b) => b.key === k)?.label ?? "невідомо",
    order: [...SIZE_BUCKETS.map((b) => b.key), "unknown"],
  },
  { key: "niche", title: "Ніша", of: (r) => r.niche, label: (k) => NICHES.find((n) => n.key === k)?.label ?? k },
  { key: "platform", title: "Платформа", of: (r) => r.platform, label: (k) => PLATFORM_LABEL[k as keyof typeof PLATFORM_LABEL] ?? k },
  { key: "variant", title: "Варіант шаблону", of: (r) => r.variant, label: (k) => `Шаблон ${k}`, order: ["A", "B"] },
  { key: "weekday", title: "День відправки", of: (r) => String(r.weekday), label: (k) => WEEKDAYS[Number(k)], order: ["0", "1", "2", "3", "4", "5", "6"] },
  { key: "daypart", title: "Час відправки", of: (r) => DAYPARTS.find((d) => d.test(r.hour))!.key, label: (k) => DAYPARTS.find((d) => d.key === k)!.label, order: DAYPARTS.map((d) => d.key) },
];

export function overall(rows: OutreachRow[]) {
  const replies = rows.filter((r) => r.replied).length;
  return { n: rows.length, replies, ...wilson(replies, rows.length) };
}

export function computeSlices(rows: OutreachRow[]): Dimension[] {
  const total = rows.length;
  const totalReplies = rows.filter((r) => r.replied).length;
  return DIMENSIONS.map((d) => {
    const groups = new Map<string, { n: number; r: number }>();
    for (const row of rows) {
      const k = d.of(row);
      const g = groups.get(k) ?? { n: 0, r: 0 };
      g.n++;
      if (row.replied) g.r++;
      groups.set(k, g);
    }
    const keys = d.order ? d.order.filter((k) => groups.has(k)) : [...groups.keys()].sort((a, b) => groups.get(b)!.n - groups.get(a)!.n);
    return {
      key: d.key,
      title: d.title,
      rows: keys.map((k) => {
        const g = groups.get(k)!;
        const w = wilson(g.r, g.n);
        const t = twoProportionTest(g.r, g.n, totalReplies - g.r, total - g.n);
        return { key: k, label: d.label(k), n: g.n, replies: g.r, rate: w.rate, low: w.low, high: w.high, enough: g.n >= MIN_N, diff: t.diff, p: t.p };
      }),
    };
  });
}

export type Finding = {
  dimension: string;
  label: string;
  rate: number;
  others: number;
  n: number;
  diff: number;
  p: number;
  /** "ab": the planned template experiment, tested on its own; "exploratory": found by scanning slices */
  kind: "ab" | "exploratory";
};

/**
 * Two kinds of evidence, treated differently:
 * - the A/B test of templates is a hypothesis stated before the data: tested alone at α = 0.05;
 * - every other slice is exploration: each is compared with "everyone else", and the whole set goes
 *   through Benjamini–Hochberg (FDR q = 10%), because scanning dozens of slices guarantees false patterns.
 * Slices with fewer than MIN_N letters take part in neither.
 */
export function findings(dims: Dimension[], q = 0.1, alpha = 0.05): Finding[] {
  const toFinding = (d: Dimension, r: SliceRow, kind: Finding["kind"]): Finding => ({
    dimension: d.title, label: r.label, rate: r.rate, others: r.rate - r.diff, n: r.n, diff: r.diff, p: r.p, kind,
  });
  const out: Finding[] = [];

  const ab = dims.find((d) => d.key === "variant");
  if (ab && ab.rows.length === 2 && ab.rows.every((r) => r.enough)) {
    const better = ab.rows.find((r) => r.diff > 0);
    if (better && better.p < alpha) out.push(toFinding(ab, better, "ab"));
  }

  const candidates = dims
    .filter((d) => d.key !== "variant")
    // in a two-way split both rows are the same comparison: keep only the better one
    .flatMap((d) => d.rows.filter((r) => r.enough && (d.rows.length !== 2 || r.diff > 0)).map((r) => ({ d, r })));
  const keep = benjaminiHochberg(candidates.map((c) => c.r.p), q);
  out.push(...candidates.filter((_, i) => keep[i]).map(({ d, r }) => toFinding(d, r, "exploratory")));

  return out.sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff));
}

/** Best send slot (weekday × part of day) by the LOWER bound of its interval: the most reliable, not the luckiest. */
export function bestSlot(rows: OutreachRow[]) {
  const map = new Map<string, { weekday: number; part: string; n: number; r: number }>();
  for (const row of rows) {
    const part = DAYPARTS.find((d) => d.test(row.hour))!.key;
    const k = `${row.weekday}|${part}`;
    const g = map.get(k) ?? { weekday: row.weekday, part, n: 0, r: 0 };
    g.n++;
    if (row.replied) g.r++;
    map.set(k, g);
  }
  const scored = [...map.values()].filter((g) => g.n >= MIN_N).map((g) => ({ ...g, ...wilson(g.r, g.n) }));
  scored.sort((a, b) => b.low - a.low);
  const best = scored[0];
  if (!best) return null;
  return { label: `${WEEKDAYS[best.weekday]}, ${DAYPARTS.find((d) => d.key === best.part)!.label.toLowerCase()}`, ...best };
}

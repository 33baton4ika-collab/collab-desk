/** Pure money math and promo codes: shared by the pages, the demo generator and tests. */

/** Cost per 1000 views, UAH. Null until both the fee and the views are known. */
export function cpm(fee: number | null | undefined, views: number | null | undefined): number | null {
  return fee && views ? Math.round((fee / views) * 1000) : null;
}

/** Revenue minus the fee. Null until revenue is known. */
export function profit(fee: number | null | undefined, revenue: number | null | undefined): number | null {
  return fee && revenue !== null && revenue !== undefined ? revenue - fee : null;
}

/** Payback (ROMI): (revenue − fee) / fee. 0.8 = +80%, −0.4 = lost 40% of the fee. */
export function romi(fee: number | null | undefined, revenue: number | null | undefined): number | null {
  return fee && revenue !== null && revenue !== undefined ? (revenue - fee) / fee : null;
}

/** What one buyer cost: fee / orders. */
export function costPerOrder(fee: number | null | undefined, orders: number | null | undefined): number | null {
  return fee && orders ? Math.round(fee / orders) : null;
}

export const fmtRomi = (r: number) => `${r >= 0 ? "+" : "−"}${Math.round(Math.abs(r) * 100)}%`;

const UA: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "h", ґ: "g", д: "d", е: "e", є: "ie", ж: "zh", з: "z", и: "y", і: "i", ї: "i", й: "i", к: "k", л: "l",
  м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f", х: "kh", ц: "ts", ч: "ch", ш: "sh", щ: "shch", ь: "", ю: "iu",
  я: "ia", ы: "y", э: "e", ё: "io", ъ: "",
};
const latin = (s: string) =>
  [...s.toLowerCase()].map((c) => UA[c] ?? c).join("").toUpperCase().replace(/[^A-Z0-9]/g, "");

/**
 * The blogger's promo code: brand + who it belongs to, readable when said aloud in a video.
 * «Тиша» + demo_olena_food_12 → TYSHA-OLENA12; «Тиша» + olga.cooks → TYSHA-OLGACOOKS.
 */
export function promoCodeFor(brand: string, handle: string): string {
  const b = latin(brand).slice(0, 8) || "BRAND";
  const h = handle.replace(/^@/, "").replace(/^demo_/, "");
  const parts = h.split(/[_.\-]+/).filter(Boolean);
  const digits = h.match(/\d+$/)?.[0] ?? "";
  const name = latin(parts[0] ?? h);
  const who = (parts.length > 2 && digits ? name + digits : latin(h)).slice(0, 12) || "X";
  return `${b}-${who}`;
}

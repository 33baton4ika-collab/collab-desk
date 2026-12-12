/** "8.97M" → 8970000, "12,3K" → 12300, "1 234" → 1234, "1.2 тис." → 1200. Returns null if not a number. */
export function parseCompactNumber(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const s = raw.trim().toLowerCase().replace(/ /g, " ");
  const m = s.match(/^([\d\s.,]+)\s*(k|m|b|тис\.?|млн|млрд)?/u);
  if (!m) return null;
  let num = m[1].replace(/\s/g, "");
  // "12,3" → decimal comma; "1,234" (thousands) only when 3 digits follow and no suffix
  if (/^\d+,\d{3}$/.test(num) && !m[2]) num = num.replace(",", "");
  num = num.replace(",", ".");
  const value = Number(num);
  if (!Number.isFinite(value)) return null;
  const mult = { k: 1e3, "тис": 1e3, "тис.": 1e3, m: 1e6, "млн": 1e6, b: 1e9, "млрд": 1e9 }[m[2] ?? ""] ?? 1;
  return Math.round(value * mult);
}

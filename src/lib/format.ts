import { DEFAULT_TZ } from "./time";

const nf = new Intl.NumberFormat("uk-UA");
export const fmtInt = (n: number) => nf.format(n);
export const fmtPct = (x: number | null, digits = 0) => (x === null ? "—" : `${(x * 100).toFixed(digits)}%`);

/** 12 400 → «12,4 тис.», 1 250 000 → «1,3 млн» */
export function fmtCompact(n: number | null | undefined): string {
  if (n === null || n === undefined) return "—";
  return new Intl.NumberFormat("uk-UA", { notation: "compact", maximumFractionDigits: 1 }).format(n);
}

export function fmtDate(d: Date | string, withTime = false): string {
  const date = typeof d === "string" ? new Date(d) : d;
  return date.toLocaleString("uk-UA", {
    timeZone: DEFAULT_TZ,
    day: "numeric",
    month: "short",
    ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export const PLATFORM_LABEL = { telegram: "Telegram", youtube: "YouTube", instagram: "Instagram", tiktok: "TikTok" } as const;

/** Ukrainian plural: plural(22, ["угода", "угоди", "угод"]) → "угоди". */
export function plural(n: number, [one, few, many]: [string, string, string]): string {
  const a = Math.abs(n) % 100;
  const b = a % 10;
  if (a > 10 && a < 20) return many;
  if (b === 1) return one;
  if (b >= 2 && b <= 4) return few;
  return many;
}

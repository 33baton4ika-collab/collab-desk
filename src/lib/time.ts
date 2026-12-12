/** Timezone helpers without a date library. Weekday: 0 = Monday … 6 = Sunday. */

export const DEFAULT_TZ = "Europe/Kyiv";

export type ZonedParts = { year: number; month: number; day: number; hour: number; minute: number; weekday: number };

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export function zonedParts(date: Date, tz = DEFAULT_TZ): ZonedParts {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: tz,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    weekday: "short",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return {
    year: +get("year"),
    month: +get("month"),
    day: +get("day"),
    hour: +get("hour"),
    minute: +get("minute"),
    weekday: WEEKDAYS.indexOf(get("weekday")),
  };
}

/** Wall-clock time in `tz` → UTC Date. */
export function fromZoned(year: number, month: number, day: number, hour = 0, minute = 0, tz = DEFAULT_TZ): Date {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // offset of tz at that moment; iterate once more to settle around DST switches
  let ts = guess;
  for (let i = 0; i < 2; i++) {
    const p = zonedParts(new Date(ts), tz);
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
    ts = guess - (asUtc - ts);
  }
  return new Date(ts);
}

/** YYYY-MM-DD of the date in tz. */
export function isoDay(date: Date, tz = DEFAULT_TZ): string {
  const p = zonedParts(date, tz);
  return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}`;
}

export const DAY_MS = 86_400_000;
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY_MS);

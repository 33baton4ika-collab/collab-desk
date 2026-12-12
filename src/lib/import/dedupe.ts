import type { Platform } from "@/db/schema";

type Keyed = { platform: Platform; profileUrlNorm: string; handleNorm: string; rowNumber: number };

export type Duplicate<T> = { item: T; reason: string };

const urlKey = (x: Pick<Keyed, "platform" | "profileUrlNorm">) => `${x.platform}|u|${x.profileUrlNorm}`;
const handleKey = (x: Pick<Keyed, "platform" | "handleNorm">) => `${x.platform}|h|${x.handleNorm}`;

/**
 * Split contacts into unique and duplicates.
 * A contact is a duplicate if, within the same platform, its normalized link OR handle
 * matches an existing blogger or an earlier row of the same import.
 */
export function dedupe<T extends Keyed>(
  items: T[],
  existing: Pick<Keyed, "platform" | "profileUrlNorm" | "handleNorm">[] = [],
): { unique: T[]; duplicates: Duplicate<T>[] } {
  const seen = new Map<string, string>(); // key → human description of the first occurrence
  for (const e of existing) {
    seen.set(urlKey(e), "вже є в базі");
    seen.set(handleKey(e), "вже є в базі");
  }

  const unique: T[] = [];
  const duplicates: Duplicate<T>[] = [];
  for (const item of items) {
    const byUrl = seen.get(urlKey(item));
    const byHandle = seen.get(handleKey(item));
    const hit = byUrl ?? byHandle;
    if (hit) {
      const what = byUrl ? "посилання" : "нік";
      duplicates.push({ item, reason: `дубль (збігається ${what}): ${hit}` });
      continue;
    }
    const first = `рядок ${item.rowNumber}`;
    seen.set(urlKey(item), first);
    seen.set(handleKey(item), first);
    unique.push(item);
  }
  return { unique, duplicates };
}

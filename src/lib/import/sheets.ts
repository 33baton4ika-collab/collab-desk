import { parseCsv, tableFromMatrix, type ParsedTable } from "./parse";

/**
 * Google Sheets import.
 *
 * Preferred path: official Sheets API v4 with an API key (GOOGLE_API_KEY). It needs the sheet
 * to be shared as "anyone with the link can view" — no OAuth, no access to the user's Drive.
 * Fallback when no key is configured: the sheet's public CSV export URL (same sharing rule).
 * The report says which path was used, so the fallback is never silent.
 */

export type SheetRef = { spreadsheetId: string; gid: string | null };
export type SheetsResult =
  | { ok: true; table: ParsedTable; via: "sheets_api" | "csv_export"; note?: string }
  | { ok: false; error: string };

/** The key is not allowed to call the Sheets API (API disabled or not in the key's restrictions). */
class ApiNotAllowed extends Error {}

export function parseSheetUrl(raw: string): SheetRef | null {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.hostname !== "docs.google.com") return null;
  const m = url.pathname.match(/^\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/);
  if (!m) return null;
  const gid = url.hash.match(/gid=(\d+)/)?.[1] ?? url.searchParams.get("gid");
  return { spreadsheetId: m[1], gid };
}

const NOT_SHARED =
  "таблиця недоступна: відкрийте доступ «Усі, хто має посилання — читач» і спробуйте ще раз";

type Fetch = typeof fetch;

export async function fetchSheet(
  rawUrl: string,
  { apiKey = process.env.GOOGLE_API_KEY, fetchImpl = fetch }: { apiKey?: string; fetchImpl?: Fetch } = {},
): Promise<SheetsResult> {
  const ref = parseSheetUrl(rawUrl);
  if (!ref) {
    return { ok: false, error: "це не схоже на посилання на Google Таблицю (docs.google.com/spreadsheets/d/…)" };
  }
  try {
    if (!apiKey) return await viaCsvExport(ref, fetchImpl);
    try {
      return await viaApi(ref, apiKey, fetchImpl);
    } catch (e) {
      if (!(e instanceof ApiNotAllowed)) throw e;
      // say why, then still try the public CSV export so the user is not blocked
      const r = await viaCsvExport(ref, fetchImpl);
      return r.ok ? { ...r, note: "Ключу Google не дозволено Sheets API (увімкніть «Google Sheets API» в Google Cloud і додайте його в обмеження ключа). Таблицю прочитано через публічний CSV-експорт." } : r;
    }
  } catch (e) {
    console.error("[sheets] fetch failed", e);
    return { ok: false, error: "не вдалося зв'язатися з Google. Спробуйте ще раз за хвилину" };
  }
}

async function viaApi(ref: SheetRef, key: string, f: Fetch): Promise<SheetsResult> {
  const base = `https://sheets.googleapis.com/v4/spreadsheets/${ref.spreadsheetId}`;
  const meta = await f(`${base}?fields=sheets.properties(sheetId,title)&key=${encodeURIComponent(key)}`);
  if (meta.status === 403) {
    const body = await meta.text().catch(() => "");
    // "Permission denied on the service", SERVICE_DISABLED, API_KEY_SERVICE_BLOCKED: a key problem, not a sharing problem
    if (/on the service|SERVICE_DISABLED|API_KEY_SERVICE_BLOCKED|has not been used|is disabled|blocked/i.test(body)) throw new ApiNotAllowed();
    return { ok: false, error: NOT_SHARED };
  }
  if (meta.status === 404) return { ok: false, error: NOT_SHARED };
  if (!meta.ok) return { ok: false, error: `Google Sheets API відповів помилкою ${meta.status}` };

  const { sheets = [] } = (await meta.json()) as { sheets?: { properties: { sheetId: number; title: string } }[] };
  const sheet = ref.gid ? sheets.find((s) => String(s.properties.sheetId) === ref.gid) : sheets[0];
  if (!sheet) return { ok: false, error: "аркуш із цього посилання не знайдено в таблиці" };

  const range = encodeURIComponent(`'${sheet.properties.title.replace(/'/g, "''")}'`);
  const res = await f(`${base}/values/${range}?valueRenderOption=FORMATTED_VALUE&key=${encodeURIComponent(key)}`);
  if (!res.ok) return { ok: false, error: `Google Sheets API відповів помилкою ${res.status}` };
  const { values = [] } = (await res.json()) as { values?: string[][] };
  return { ok: true, via: "sheets_api", table: tableFromMatrix(values) };
}

async function viaCsvExport(ref: SheetRef, f: Fetch): Promise<SheetsResult> {
  const url = `https://docs.google.com/spreadsheets/d/${ref.spreadsheetId}/export?format=csv${ref.gid ? `&gid=${ref.gid}` : ""}`;
  const res = await f(url, { redirect: "follow" });
  // a private sheet redirects to the Google sign-in page and answers with HTML
  const type = res.headers.get("content-type") ?? "";
  if (!res.ok || !type.includes("text/csv")) return { ok: false, error: NOT_SHARED };
  return { ok: true, via: "csv_export", table: parseCsv(await res.text()) };
}

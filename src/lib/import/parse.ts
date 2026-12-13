import Papa from "papaparse";

/** Canonical import columns. Spreadsheets in the wild use many names for each. */
export const FIELDS = ["name", "handle", "platform", "profile_url", "niche", "contact", "email", "subscribers", "notes"] as const;
export type Field = (typeof FIELDS)[number];
export type RawRow = Partial<Record<Field, string>>;

const ALIASES: Record<Field, string[]> = {
  name: ["name", "full name", "ім'я", "імʼя", "ім’я", "імя", "имя", "блогер", "blogger", "канал", "назва каналу", "название канала", "channel", "назва", "название"],
  handle: ["handle", "nick", "nickname", "username", "нік", "ник", "нікнейм", "никнейм", "логін"],
  platform: ["platform", "платформа", "соцмережа", "соцсеть", "network"],
  profile_url: ["profile_url", "profile", "url", "link", "profile link", "посилання", "ссылка", "посилання на профіль", "ссылка на профиль", "профіль", "профиль"],
  niche: ["niche", "topic", "category", "ніша", "ниша", "тематика", "категорія", "категория"],
  contact: ["contact", "other contact", "інший контакт", "другой контакт", "контакт", "contacts", "контакти", "контакты", "email або контакт", "email или контакт"],
  email: ["email", "e-mail", "mail", "пошта", "почта", "емейл", "имейл"],
  subscribers: ["subscribers", "followers", "підписники", "підписників", "подписчики", "аудиторія", "аудитория", "фоловери", "фолловеры"],
  notes: ["notes", "note", "comment", "comments", "нотатки", "заметки", "коментар", "комментарий", "примітки", "опис", "описание", "description", "про блогера"],
};

const ALIAS_TO_FIELD = new Map<string, Field>();
for (const field of FIELDS) for (const alias of ALIASES[field]) ALIAS_TO_FIELD.set(norm(alias), field);

function norm(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[’ʼ`]/g, "'")
    .replace(/[_\s]+/g, " ");
}

export type ParsedTable = {
  rows: { rowNumber: number; data: RawRow }[];
  /** Problems with the table itself (not with a single row). */
  tableErrors: string[];
  unknownColumns: string[];
};

/** Map header names to fields; tolerant to language, case, underscores. */
export function mapHeaders(headers: string[]) {
  const mapping: (Field | null)[] = [];
  const unknown: string[] = [];
  const seen = new Set<Field>();
  for (const h of headers) {
    const f = ALIAS_TO_FIELD.get(norm(h)) ?? null;
    if (f && !seen.has(f)) {
      mapping.push(f);
      seen.add(f);
    } else {
      mapping.push(null);
      if (h.trim()) unknown.push(h.trim());
    }
  }
  return { mapping, unknown, found: seen };
}

/** Rows given as arrays (Google Sheets API returns this shape). Row numbers match the sheet. */
export function tableFromMatrix(matrix: string[][]): ParsedTable {
  const tableErrors: string[] = [];
  const headerIdx = matrix.findIndex((r) => r.some((c) => (c ?? "").trim() !== ""));
  if (headerIdx === -1) return { rows: [], tableErrors: ["таблиця порожня"], unknownColumns: [] };

  const { mapping, unknown, found } = mapHeaders(matrix[headerIdx]);
  if (!found.has("profile_url")) {
    tableErrors.push(
      "не знайдено колонку з посиланням на профіль (очікується «Посилання», «profile_url» або «link»)",
    );
  }

  const rows: ParsedTable["rows"] = [];
  for (let i = headerIdx + 1; i < matrix.length; i++) {
    const cells = matrix[i] ?? [];
    if (cells.every((c) => (c ?? "").trim() === "")) continue; // skip blank lines silently
    const data: RawRow = {};
    mapping.forEach((field, col) => {
      const v = (cells[col] ?? "").trim();
      if (field && v) data[field] = v;
    });
    rows.push({ rowNumber: i + 1, data }); // 1-based, header counts as a row, like in a spreadsheet
  }
  return { rows, tableErrors, unknownColumns: unknown };
}

export function parseCsv(text: string): ParsedTable {
  const clean = text.replace(/^﻿/, ""); // Excel adds a BOM
  const res = Papa.parse<string[]>(clean, { skipEmptyLines: false, delimiter: guessDelimiter(clean) });
  const table = tableFromMatrix(res.data.map((r) => r.map((c) => String(c ?? ""))));
  const fatal = res.errors.filter((e) => e.type === "Quotes");
  for (const e of fatal) {
    table.tableErrors.push(`рядок ${(e.row ?? 0) + 1}: незакриті лапки, рядок може бути зчитаний неправильно`);
  }
  return table;
}

/** Excel in UA/RU locales saves CSV with ";", Google Sheets with ",". Decide by the header line. */
function guessDelimiter(text: string): string {
  const header = text.split(/\r?\n/).find((l) => l.trim()) ?? "";
  const counts = [",", ";", "\t"].map((d) => [d, header.split(d).length - 1] as const);
  counts.sort((a, b) => b[1] - a[1]);
  return counts[0][1] > 0 ? counts[0][0] : ",";
}

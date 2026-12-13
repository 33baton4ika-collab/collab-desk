import { templateCsv } from "@/lib/export/bloggers-csv";

/** Empty sheet with the right columns and two example rows. */
export function GET() {
  return new Response(templateCsv(), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="collab-desk-template.csv"',
    },
  });
}

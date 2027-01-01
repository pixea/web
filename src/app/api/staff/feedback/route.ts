import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { feedbackEntries } from "@/shop/feedback-insights";

/** A spreadsheet would run a cell that starts like a formula. */
const cell = (value: string) =>
  `"${(/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;

export async function GET() {
  if (!can((await auth())?.user, "backOffice"))
    return new Response(null, { status: 404 });
  const entries = await feedbackEntries(getDb().$client);
  const rows = [
    [
      "date",
      "order",
      "language",
      "products",
      "praise",
      "criticism",
      "state",
      "response",
    ],
    ...entries.map((entry) => [
      entry.created.slice(0, 10),
      entry.reference,
      entry.language,
      entry.products.map(({ name }) => name?.sk).join(", "),
      ...(["praise", "criticism"] as const).map((mood) =>
        entry.labels
          .filter((label) => label.mood === mood)
          .map(({ topic }) => topic)
          .join(", "),
      ),
      entry.state,
      entry.response,
    ]),
  ];
  return new Response(
    "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n"),
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": 'attachment; filename="pixea-feedback.csv"',
      },
    },
  );
}

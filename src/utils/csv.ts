/** A spreadsheet would run a cell that starts like a formula. */
const cell = (value: string) =>
  `"${(/^[=+\-@\t\r]/.test(value) ? "'" + value : value).replaceAll('"', '""')}"`;

/** A private download that opens with the right letters in Excel. */
export const csv = (name: string, rows: string[][]) =>
  new Response(
    "\uFEFF" + rows.map((row) => row.map(cell).join(";")).join("\r\n"),
    {
      headers: {
        "Cache-Control": "private, no-store",
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${name}.csv"`,
      },
    },
  );

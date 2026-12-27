import { z } from "zod";

const entry = z.object({
  text: z.string().trim().min(1).max(500),
  actor: z.string().min(1),
  at: z.iso.datetime(),
  kind: z.enum(["note", "close", "link"]),
});
export type Entry = z.infer<typeof entry>;

export function history(record: {
  decision: string | null;
  reviewed: string | null;
  reviewer: string | null;
}): Entry[] {
  if (!record.decision) return [];
  let saved: unknown;
  if (record.decision.startsWith('{"entries":')) {
    try {
      saved = JSON.parse(record.decision);
    } catch {
      saved = null;
    }
    const data = z.object({ entries: z.array(entry) }).safeParse(saved);
    if (data.success) return data.data.entries;
  }
  return [
    {
      text: record.decision,
      actor: record.reviewer ?? "",
      at: record.reviewed ?? "",
      kind: record.reviewed ? "close" : "note",
    },
  ];
}

export async function reviewTransfer(
  db: D1Database,
  id: string,
  actor: string,
  version: number,
  kind: "note" | "close",
  text: string,
) {
  const next = entry.safeParse({
    kind,
    text,
    actor,
    at: new Date().toISOString(),
  });
  if (
    (kind !== "close" && kind !== "note") ||
    !next.success ||
    typeof id !== "string"
  )
    return false;
  const row = await db
    .prepare(
      "SELECT reviewed,reviewer,decision FROM bankMovement WHERE id=? AND reviewed IS NULL AND reason<>'matched'",
    )
    .bind(id)
    .first<{
      decision: string | null;
      reviewed: null;
      reviewer: string | null;
    }>();
  if (!row) return false;
  const entries = history(row);
  if (version !== entries.length) return false;
  entries.push(next.data);
  const close = kind === "close";
  const result = await db
    .prepare(
      `UPDATE bankMovement SET decision=?,reviewer=?,reviewed=?
    WHERE id=? AND decision IS ? AND reviewed IS NULL AND reason<>'matched'`,
    )
    .bind(
      JSON.stringify({ entries }),
      close ? actor : null,
      close ? next.data.at : null,
      id,
      row.decision,
    )
    .run();
  return result.meta.changes === 1;
}

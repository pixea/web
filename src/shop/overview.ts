import { DateTime } from "luxon";
import { stages, type Status } from "./sequence.ts";

const accepted =
  "snapshot IS NOT NULL AND reference IS NOT NULL AND total IS NOT NULL";

type Total = { count: number; cents: number };

/** The numbers at the top of the dashboard. */
export async function overview(db: D1Database, now = Date.now()) {
  const today = DateTime.fromMillis(now, {
    zone: "Europe/Bratislava",
  }).startOf("day");
  const iso = (date: DateTime) => date.toUTC().toISO()!;
  const since = db.prepare(
    `SELECT count(*) count,coalesce(sum(total),0) cents FROM "order"
    WHERE created>=? AND cancelledAt IS NULL AND ${accepted}`,
  );
  const [counts, day, week, latest] = await db.batch([
    db
      .prepare(
        `SELECT status,count(*) count FROM "order"
        WHERE status IN (${stages.map(() => "?").join(",")}) AND cancelledAt IS NULL AND ${accepted}
        GROUP BY status`,
      )
      .bind(...stages),
    since.bind(iso(today)),
    since.bind(iso(today.minus({ days: 6 }))),
    db.prepare(
      `SELECT id,reference,created,total,status,cancelledAt FROM "order"
      WHERE ${accepted} ORDER BY created DESC,id DESC LIMIT 8`,
    ),
  ]);
  return {
    stages: Object.fromEntries(
      (counts.results as { status: Status; count: number }[]).map(
        ({ status, count }) => [status, count],
      ),
    ) as Partial<Record<Status, number>>,
    today: day.results[0] as Total,
    week: week.results[0] as Total,
    latest: latest.results as {
      id: string;
      reference: string;
      created: string;
      total: number;
      status: Status;
      cancelledAt: number | null;
    }[],
  };
}

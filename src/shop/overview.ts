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
  const from = today.minus({ days: 13 });
  const [counts, day, week, latest, recent] = await db.batch([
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
    db
      .prepare(
        `SELECT created,total FROM "order" WHERE created>=? AND cancelledAt IS NULL AND ${accepted}`,
      )
      .bind(iso(from)),
  ]);
  // Days are counted in local time, so clock changes don't move an order.
  const days = Array.from({ length: 14 }, (_, i) => ({
    date: from.plus({ days: i }).toISODate()!,
    cents: 0,
  }));
  for (const { created, total } of recent.results as {
    created: string;
    total: number;
  }[]) {
    const date = DateTime.fromISO(created, {
      zone: "Europe/Bratislava",
    }).toISODate();
    const entry = days.find((item) => item.date === date);
    if (entry) entry.cents += total;
  }
  return {
    days: days.slice(7),
    before: days.slice(0, 7).reduce((sum, { cents }) => sum + cents, 0),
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

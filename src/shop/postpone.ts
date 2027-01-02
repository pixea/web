import {
  attentionKey,
  nextOpening,
  type AttentionItem,
  type Calendar,
  type Sources,
} from "./attention.ts";

/** Takes put off problems out of the sources. */
export async function splitPostponed(
  db: D1Database,
  sources: Sources,
  now: number,
) {
  const waiting = new Map(
    (
      await db
        .prepare("SELECT key,until FROM postponed WHERE until>?")
        .bind(now)
        .all<{ key: string; until: number }>()
        .catch(() => ({ results: [] }))
    ).results.map(({ key, until }) => [key, until]),
  );
  const postponed: (AttentionItem & { until: number })[] = [];
  const left = Object.fromEntries(
    Object.entries(sources).map(([name, items]) => [
      name,
      items?.filter((item) => {
        const until = waiting.get(attentionKey(item));
        if (until) postponed.push({ ...item, until });
        return !until;
      }),
    ]),
  ) as Sources;
  return { sources: left, postponed };
}

/** Puts problems off until the shop opens tomorrow, or brings them back. */
export async function postpone(
  db: D1Database,
  keys: string[],
  on: boolean,
  userId: string,
  calendar?: Calendar,
  now = Date.now(),
) {
  const list = JSON.stringify(keys);
  await db.batch([
    db
      .prepare(
        "DELETE FROM postponed WHERE until<=? OR key IN (SELECT value FROM json_each(?))",
      )
      .bind(now, list),
    ...(on
      ? [
          db
            .prepare(
              "INSERT INTO postponed(key,until,changedBy) SELECT DISTINCT value,?,? FROM json_each(?)",
            )
            .bind(nextOpening(now, calendar), userId, list),
        ]
      : []),
  ]);
}

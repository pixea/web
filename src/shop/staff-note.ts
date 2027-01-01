export type Subject = { order: string } | { user: string };
export type Note = { body: string; changedAt: number };

const column = (subject: Subject) =>
  "order" in subject
    ? (["orderId", subject.order] as const)
    : (["userId", subject.user] as const);

export async function readNote(db: D1Database, subject: Subject) {
  const [name, id] = column(subject);
  return (
    (await db
      .prepare(`SELECT body,changedAt FROM staffNote WHERE ${name}=?`)
      .bind(id)
      .first<Note>()) ?? undefined
  );
}

/** Saves only over the version the person has seen. */
export async function writeNote(
  db: D1Database,
  subject: Subject,
  body: string,
  seen: number,
  userId: string,
  now = Date.now(),
) {
  const [name, id] = column(subject);
  const next = Math.max(now, seen + 1);
  const { meta } = seen
    ? await db
        .prepare(
          `UPDATE staffNote SET body=?,changedBy=?,changedAt=? WHERE ${name}=? AND changedAt=?`,
        )
        .bind(body, userId, next, id, seen)
        .run()
    : await db
        .prepare(
          `INSERT INTO staffNote(id,${name},body,changedBy,changedAt)
          SELECT ?,id,?,?,? FROM "${name === "orderId" ? "order" : "user"}" WHERE id=?
          ON CONFLICT DO NOTHING`,
        )
        .bind(crypto.randomUUID(), body, userId, next, id)
        .run();
  return meta.changes === 1 ? next : undefined;
}

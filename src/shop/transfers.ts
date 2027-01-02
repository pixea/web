import { z } from "zod";

const key = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);
const statement = z
  .object({
    source: key,
    iban: z
      .string()
      .regex(/^SK\d{22}$/)
      .optional(),
    after: key.or(z.literal("")),
    cursor: key,
    movements: z
      .array(
        z.object({
          id: key,
          cents: z.int(),
          currency: z.string().regex(/^[A-Z]{3}$/),
          reference: z.string().trim().max(40).nullable(),
          booked: z.iso.datetime(),
          dayEnd: z.iso.datetime().optional(),
          ambiguous: z.boolean().optional(),
          sender: z.string().max(140).nullish(),
        }),
      )
      .max(30),
  })
  .refine((data) => data.cursor !== data.after);

export async function importBooked(db: D1Database, input: unknown) {
  const page = statement.parse(input);
  const position =
    "coalesce((SELECT cursor FROM bankSync WHERE source=?),'')=?";
  const insert =
    db.prepare(`INSERT INTO bankMovement(id,source,booked,reference,cents,currency,orderId,reason,invoiceEvent,sender)
    SELECT m.id,m.source,m.booked,m.reference,m.cents,m.currency,o.id,
    CASE
      WHEN m.cents<=0 THEN 'reversal'
      WHEN o.id IS NULL THEN 'unknown'
      WHEN m.currency!='EUR' THEN 'currency'
      WHEN o.paid=1 OR o.settledBy IS NOT NULL OR o.settledAt IS NOT NULL OR o.settledCents IS NOT NULL THEN 'settled'
      WHEN json_extract(o.snapshot,'$.checkout.payment') IS NOT 'transfer' THEN 'method'
      WHEN m.iban IS NOT NULL AND json_extract(o.snapshot,'$.bank.iban') IS NOT m.iban THEN 'changed'
      WHEN o.cancelledAt IS NOT NULL OR o.total IS NULL OR o.total IS NOT json_extract(o.snapshot,'$.total') OR o.status='delivered' OR julianday(o.created)>julianday(m.through) THEN 'changed'
      WHEN EXISTS (SELECT 1 FROM invoice i WHERE i.orderId=o.id AND i.kind='correction') THEN 'changed'
      WHEN m.cents<o.total THEN 'partial'
      WHEN m.cents>o.total THEN 'excess'
      WHEN m.ambiguous OR EXISTS (SELECT 1 FROM bankMovement p WHERE p.orderId=o.id AND p.reviewed IS NULL) THEN 'ambiguous'
      ELSE 'matched'
    END,NULL,m.sender
    FROM (SELECT ? id,? source,? booked,? reference,? cents,? currency,? through,? ambiguous,? iban,? sender) m
    LEFT JOIN "order" o ON o.reference=m.reference
    WHERE ${position} ON CONFLICT(id) DO NOTHING`);
  const queries = [];
  for (const entry of page.movements) {
    const id = page.source + ":" + entry.id;
    const ref = entry.reference;
    const reference =
      ref && /^\d{1,10}$/.test(ref) ? ref.padStart(10, "0") : ref;
    queries.push(
      insert.bind(
        id,
        page.source,
        entry.booked,
        reference,
        entry.cents,
        entry.currency,
        entry.dayEnd ?? entry.booked,
        entry.ambiguous ? 1 : 0,
        page.iban ?? null,
        entry.sender ?? null,
        page.source,
        page.after,
      ),
      db
        .prepare(
          `UPDATE "order" SET paid=1,settledBy=?,settledAt=?,settledCents=?
      WHERE changes()=1 AND id=(SELECT orderId FROM bankMovement WHERE id=? AND reason='matched')`,
        )
        .bind("fio:" + id, entry.booked, entry.cents, id),
      db
        .prepare(
          `UPDATE bankMovement SET invoiceEvent='payment:'||id WHERE id=? AND changes()=1`,
        )
        .bind(id),
    );
  }
  queries.push(
    db
      .prepare(
        `INSERT INTO bankSync(source,cursor,lastSync)
    SELECT ?,?,? WHERE ${position}
    ON CONFLICT(source) DO UPDATE SET cursor=excluded.cursor,lastSync=excluded.lastSync`,
      )
      .bind(
        page.source,
        page.cursor,
        new Date().toISOString(),
        page.source,
        page.after,
      ),
  );
  const result = await db.batch(queries);
  return result.at(-1)?.meta.changes === 1;
}

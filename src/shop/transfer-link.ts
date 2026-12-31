import { DateTime } from "luxon";
import { z } from "zod";
import { history } from "./transfer-review.ts";

export const target = z.object({
  id: z.string().min(1).max(128),
  reference: z.string().regex(/^\d{10}$/),
  revision: z.int().nonnegative(),
  total: z.int().positive(),
});

export type Target = z.infer<typeof target>;
type Record = {
  booked: string;
  cents: number;
  decision: string | null;
  reviewed: null;
  reviewer: null;
};

const eligible = `FROM "order" o JOIN bankMovement m ON m.id=? AND m.source='fio'
  WHERE m.reason='unknown' AND m.reviewed IS NULL AND m.orderId IS NULL AND m.invoiceEvent IS NULL
  AND m.currency='EUR' AND m.cents>0 AND m.cents=o.total AND m.booked=?
  AND o.reference=? AND o.paid=0 AND o.settledAt IS NULL AND o.settledCents IS NULL AND o.settledBy IS NULL
  AND o.status IN ('new','processed','prepared','delivery') AND o.cancelledAt IS NULL
  AND json_extract(o.snapshot,'$.total')=o.total AND json_extract(o.snapshot,'$.bank.iban')=?
  AND json_extract(o.snapshot,'$.checkout.payment')='transfer' AND julianday(o.created)<=julianday(?)
  AND NOT EXISTS (SELECT 1 FROM bankMovement p WHERE p.orderId=o.id AND (p.reviewed IS NULL OR p.reason='matched'))
  AND NOT EXISTS (SELECT 1 FROM "order" known WHERE known.reference=m.reference)
  AND NOT EXISTS (SELECT 1 FROM invoice i WHERE i.orderId=o.id AND i.kind='correction')`;

async function movement(
  db: D1Database,
  id: string,
  reference: string,
  iban: string,
) {
  if (
    typeof id !== "string" ||
    !/^fio:\d{1,20}$/.test(id) ||
    typeof reference !== "string" ||
    !/^\d{10}$/.test(reference) ||
    !iban
  )
    return;
  const row = await db
    .prepare(
      "SELECT booked,cents,decision,reviewed,reviewer FROM bankMovement WHERE id=? AND reviewed IS NULL AND reason='unknown'",
    )
    .bind(id)
    .first<Record>();
  if (!row) return;
  const end = DateTime.fromISO(row.booked, { zone: "Europe/Bratislava" })
    .endOf("day")
    .toUTC()
    .toISO();
  if (!end) return;
  return { row, args: [id, row.booked, reference, iban, end] };
}

export async function lookupTransfer(
  db: D1Database,
  id: string,
  reference: string,
  iban: string,
) {
  const found = await movement(db, id, reference, iban);
  if (!found) return null;
  return db
    .prepare("SELECT o.id,o.reference,o.revision,o.total,o.email " + eligible)
    .bind(...found.args)
    .first<Target & { email: string }>();
}

const approval = z.object({
  target,
  version: z.int().nonnegative(),
  note: z.string().trim().max(500).optional(),
});

export async function linkTransfer(
  db: D1Database,
  id: string,
  input: unknown,
  iban: string,
  actor: string,
) {
  const request = approval.safeParse(input);
  if (!actor || !request.success) return false;
  const { target: order, version } = request.data;
  const current = await movement(db, id, order.reference, iban);
  if (!current) return false;
  const { row, args } = current,
    entries = history(row);
  if (entries.length !== version || row.cents !== order.total) return false;
  const at = new Date().toISOString();
  if (request.data.note)
    entries.push({ actor, at, kind: "note", text: request.data.note });
  entries.push({ actor, at, kind: "link", text: order.reference });
  const result = await db.batch([
    db
      .prepare(
        `UPDATE bankMovement SET orderId=?,reason='matched',invoiceEvent='payment:'||id,reviewed=?,reviewer=?,decision=?
      WHERE id=? AND decision IS ? AND EXISTS(SELECT 1 ${eligible} AND o.id=? AND o.revision=? AND o.total=?)`,
      )
      .bind(
        order.id,
        at,
        actor,
        JSON.stringify({ entries }),
        id,
        row.decision,
        ...args,
        order.id,
        order.revision,
        order.total,
      ),
    db
      .prepare(
        'UPDATE "order" SET paid=1,settledBy=?,settledAt=?,settledCents=? WHERE changes()=1 AND id=?',
      )
      .bind("fio:" + id, row.booked, row.cents, order.id),
  ]);
  return result.every((r) => r.meta.changes === 1);
}

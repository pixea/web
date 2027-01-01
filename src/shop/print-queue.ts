import type { MaterialRecord } from "./materials";
import type { Line, Snapshot } from "./model";
import type { Status } from "./sequence";

export type JobKey = { orderId: string; itemId: string };
export type Misprint = JobKey & {
  id: string;
  photo: string | null;
  copies: number;
  reason: string;
  created: string;
};
export type Job = JobKey & {
  /** Position in the order, which names the files too. */
  index: number;
  line: Line;
  state: "waiting" | "printing" | "done";
  finished: string | null;
};
export type PrintOrder = {
  id: string;
  reference: string;
  status: Status;
  revision: number;
  email: string;
  recipient?: string;
  /** When the order went into production. */
  since: string;
  /** Why it should not be printed yet. */
  hold?: "payment" | "correction";
  /** The customer corrected it, so these are not the accepted photos. */
  corrected: boolean;
  photosGone: boolean;
  paid: boolean;
  total: number;
  snapshot: Snapshot;
  estimates: MaterialRecord[];
  jobs: Job[];
  misprints: Misprint[];
};

const accepted = `cancelledAt IS NULL AND snapshot IS NOT NULL
  AND reference IS NOT NULL AND total IS NOT NULL`;
const correcting = `EXISTS (SELECT 1 FROM orderCorrection c
  WHERE c.orderId="order".id AND c.submittedAt IS NULL)`;
/** Only an order in production that waits for nobody can move on. */
const printable = `status='processed' AND ${accepted} AND NOT ${correcting}`;

async function load(
  db: D1Database,
  ids: string,
  values: (string | number)[],
  now: number,
): Promise<PrintOrder[]> {
  const from = (table: string, where = "") =>
    db
      .prepare(
        `WITH ids(id) AS (${ids}) SELECT * FROM ${table} WHERE orderId IN ids ${where}`,
      )
      .bind(...values);
  const [orders, progress, spoiled] = await db.batch([
    db
      .prepare(
        `WITH ids(id) AS (${ids})
        SELECT id,reference,status,revision,paid,coalesce(settledCents,total) total,email,snapshot,materialEstimates estimates,
          photoHold,photoExpires,${correcting} correcting,
          coalesce((SELECT q.created FROM outbox q WHERE q.orderId="order".id AND q.staff=0
            AND q.status='processed' ORDER BY q.revision,q.rowid LIMIT 1),updated,created) since,
          (SELECT json_object('at',c.submittedAt,'lines',json_extract(c.response,'$.snapshot.lines'))
            FROM orderCorrection c WHERE c.orderId="order".id AND c.response IS NOT NULL
            ORDER BY c.version DESC LIMIT 1) correction
        FROM "order" WHERE id IN ids AND ${accepted} ORDER BY created,id`,
      )
      .bind(...values),
    from("printJob"),
    from("misprint", "AND finished IS NULL ORDER BY created,id"),
  ]);
  type Row = {
    id: string;
    reference: string;
    status: Status;
    revision: number;
    paid: number;
    total: number;
    email: string;
    snapshot: string;
    estimates: string | null;
    photoHold: number;
    photoExpires: number | null;
    correcting: number;
    since: string;
    correction: string | null;
  };
  type Progress = JobKey & { started: string; finished: string | null };
  const key = (orderId: string, itemId: string) => orderId + ":" + itemId;
  const done = new Map(
    (progress.results as Progress[]).map((row) => [
      key(row.orderId, row.itemId),
      row,
    ]),
  );
  return (orders.results as Row[]).map((row) => {
    const snapshot: Snapshot = JSON.parse(row.snapshot);
    const correction: { at: string; lines: Line[] } | null =
      row.correction && JSON.parse(row.correction);
    const { checkout } = snapshot;
    return {
      id: row.id,
      reference: row.reference,
      status: row.status,
      revision: row.revision,
      email: row.email,
      recipient: checkout?.recipient,
      paid: !!row.paid,
      total: row.total,
      snapshot,
      since: row.since,
      hold: row.correcting
        ? "correction"
        : checkout?.payment === "transfer" && !row.paid
          ? "payment"
          : undefined,
      corrected: !!correction,
      photosGone:
        !row.photoHold && row.photoExpires !== null && row.photoExpires <= now,
      estimates: row.estimates ? JSON.parse(row.estimates) : [],
      misprints: (spoiled.results as Misprint[]).filter(
        ({ orderId }) => orderId === row.id,
      ),
      jobs: (correction?.lines ?? snapshot.lines).map((line, index) => {
        const entry = done.get(key(row.id, line.item.id));
        // Prints made before a correction don't count any more.
        const valid =
          entry && (!correction || entry.started >= correction.at)
            ? entry
            : undefined;
        return {
          orderId: row.id,
          itemId: line.item.id,
          index,
          line,
          state: !valid ? "waiting" : valid.finished ? "done" : "printing",
          finished: valid?.finished ?? null,
        };
      }),
    };
  });
}

/** Orders in production, oldest first, with whatever was finished since a
 *  given time and every order with a spoiled print. */
export function printQueue(
  db: D1Database,
  since: number,
  now = Date.now(),
  limit = 100,
) {
  return load(
    db,
    `SELECT id FROM (SELECT id FROM "order" WHERE status='processed' AND ${accepted}
      ORDER BY created,id LIMIT ?)
     UNION SELECT orderId FROM printJob WHERE finished>=?
     UNION SELECT orderId FROM misprint WHERE finished IS NULL`,
    [limit, new Date(since).toISOString()],
    now,
  );
}

export function printOrders(db: D1Database, ids: string[], now = Date.now()) {
  return load(db, "SELECT value FROM json_each(?)", [JSON.stringify(ids)], now);
}

export async function printOrder(db: D1Database, id: string) {
  return (await printOrders(db, [id])).at(0);
}

export async function inProduction(db: D1Database) {
  return (await db
    .prepare(
      `SELECT count(*) n FROM "order" WHERE status='processed' AND ${accepted}`,
    )
    .first<number>("n"))!;
}

/** Nothing of this order is left to print. */
export const printed = (order: PrintOrder) =>
  order.status === "processed" &&
  order.hold !== "correction" &&
  !order.misprints.length &&
  order.jobs.every(({ state }) => state === "done");

const job = (order: PrintOrder | undefined, itemId: string) =>
  order?.jobs.find((item) => item.itemId === itemId);

/** Starting twice changes nothing. */
export async function startJobs(
  db: D1Database,
  keys: JobKey[],
  now = Date.now(),
) {
  const orders = await printOrders(
    db,
    keys.map(({ orderId }) => orderId),
    now,
  );
  const known = keys.every(({ orderId, itemId }) =>
    job(
      orders.find(({ id }) => id === orderId),
      itemId,
    ),
  );
  if (!keys.length || !known) return false;
  const at = new Date(now).toISOString();
  const started = await db.batch(
    keys.map(({ orderId, itemId }) =>
      db
        .prepare(
          `INSERT INTO printJob(orderId,itemId,started)
          SELECT id,?,? FROM "order" WHERE id=? AND ${printable}
          ON CONFLICT(orderId,itemId) DO UPDATE SET started=excluded.started,finished=NULL
          WHERE EXISTS (SELECT 1 FROM orderCorrection c
            WHERE c.orderId=printJob.orderId AND c.submittedAt>printJob.started)
          RETURNING 1`,
        )
        .bind(itemId, at, orderId),
    ),
  );
  if (started.every(({ results }) => results.length)) return true;
  const after = await printOrders(
    db,
    orders.map(({ id }) => id),
    now,
  );
  return keys.every(({ orderId, itemId }) => {
    const order = after.find(({ id }) => id === orderId);
    return (
      order?.status === "processed" &&
      order.hold !== "correction" &&
      job(order, itemId)?.state !== "waiting"
    );
  });
}

export async function finishJob(
  db: D1Database,
  { orderId, itemId }: JobKey,
  now = Date.now(),
) {
  const order = await printOrder(db, orderId);
  if (job(order, itemId)?.state !== "printing") return false;
  const { meta } = await db
    .prepare(
      `UPDATE printJob SET finished=? WHERE orderId=? AND itemId=? AND finished IS NULL
      AND EXISTS (SELECT 1 FROM "order" WHERE id=printJob.orderId AND ${printable})`,
    )
    .bind(new Date(now).toISOString(), orderId, itemId)
    .run();
  return meta.changes === 1;
}

/** Puts a finished job back among those being printed. */
export async function reopenJob(db: D1Database, { orderId, itemId }: JobKey) {
  const { meta } = await db
    .prepare(
      `UPDATE printJob SET finished=NULL WHERE orderId=? AND itemId=? AND finished IS NOT NULL
      AND EXISTS (SELECT 1 FROM "order" WHERE id=printJob.orderId AND ${printable})`,
    )
    .bind(orderId, itemId)
    .run();
  return meta.changes === 1;
}

export type Report = JobKey & {
  photo: string | null;
  copies: number;
  reason: string;
};

/** Can also be found while packing, so the order may be one step further. */
export async function reportMisprint(
  db: D1Database,
  { orderId, itemId, photo, copies, reason }: Report,
  now = Date.now(),
) {
  const order = await printOrder(db, orderId);
  const found = job(order, itemId);
  const files = found?.line.item.files.items;
  const text = reason.trim();
  if (
    !order ||
    !found ||
    // An order can also be moved on without using the production page.
    (found.state === "waiting" && order.status !== "prepared") ||
    !["processed", "prepared"].includes(order.status) ||
    (photo !== null && !files?.some(({ id }) => id === photo)) ||
    !Number.isInteger(copies) ||
    copies < 1 ||
    copies > 999 ||
    !text ||
    text.length > 200
  )
    return false;
  const { meta } = await db
    .prepare(
      `INSERT INTO misprint(id,orderId,itemId,photo,copies,reason,created)
      SELECT ?,id,?,?,?,?,? FROM "order" WHERE id=? AND status IN ('processed','prepared') AND ${accepted}`,
    )
    .bind(
      crypto.randomUUID(),
      itemId,
      photo,
      copies,
      text,
      new Date(now).toISOString(),
      orderId,
    )
    .run();
  return meta.changes === 1;
}

/** Returns the order the reprint belongs to. */
export async function resolveMisprint(
  db: D1Database,
  id: string,
  now = Date.now(),
) {
  return db
    .prepare(
      "UPDATE misprint SET finished=? WHERE id=? AND finished IS NULL RETURNING orderId",
    )
    .bind(new Date(now).toISOString(), id)
    .first<string>("orderId");
}

/** What the unfinished jobs will use up, from the estimates made when the
 *  customer ordered. */
export function materialNeeds(orders: PrintOrder[]) {
  const totals = new Map<
    string,
    { name: string; unit: string; quantity: number }
  >();
  let unknown = 0;
  for (const order of orders) {
    if (order.status !== "processed") continue;
    for (const { itemId, state } of order.jobs) {
      if (state === "done") continue;
      // A correction can change the size, so its old estimate may be wrong.
      const estimate =
        !order.corrected &&
        order.estimates.find((record) => record.itemId === itemId);
      if (!estimate) {
        unknown++;
        continue;
      }
      for (const { name, unit, quantity } of estimate.entries) {
        const key = name + "\n" + unit;
        const total = totals.get(key) ?? { name, unit, quantity: 0 };
        // Four decimals, the same as the estimates themselves.
        total.quantity = Math.round((total.quantity + quantity) * 1e4) / 1e4;
        totals.set(key, total);
      }
    }
  }
  return {
    materials: [...totals.values()].sort((a, b) =>
      a.name.localeCompare(b.name),
    ),
    unknown,
  };
}

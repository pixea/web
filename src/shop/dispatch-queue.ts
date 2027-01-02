import { printOrders, type PrintOrder } from "./print-queue.ts";

export type Packet = { state: string; barcode: string | null; created: number };
export type Parcel = {
  order: PrintOrder;
  /** Why it can't be packed yet. */
  blocked?: "correction" | "reprint";
  packed: string | null;
  /** From staff, or from Packeta. */
  tracking: string | null;
  packet: Packet | null;
  /** When it got ready to pack, or left the shop. */
  since: string;
};

const accepted = `cancelledAt IS NULL AND snapshot IS NOT NULL
  AND reference IS NOT NULL AND total IS NOT NULL`;
/** Nothing may leave while the customer or the printer still has work. */
const packable = `status='prepared' AND ${accepted}
  AND NOT EXISTS (SELECT 1 FROM orderCorrection c WHERE c.orderId="order".id AND c.submittedAt IS NULL)
  AND NOT EXISTS (SELECT 1 FROM misprint m WHERE m.orderId="order".id AND m.finished IS NULL)`;
// Sent back to production, reprinted or corrected, an order has to be packed
// again. The first email about the stage tells when it got there.
const reached = (status: string) =>
  `(SELECT min(q.created) FROM outbox q WHERE q.orderId="order".id AND q.staff=0 AND q.status=${status})`;
const packed = `EXISTS (SELECT 1 FROM parcel p WHERE p.orderId="order".id
  AND p.packed>=max(coalesce(${reached("'prepared'")},''),
    coalesce((SELECT max(m.finished) FROM misprint m WHERE m.orderId="order".id),''),
    coalesce((SELECT max(c.submittedAt) FROM orderCorrection c WHERE c.orderId="order".id),'')))`;

export async function findParcels(
  db: D1Database,
  ids: string[],
  now = Date.now(),
): Promise<Parcel[]> {
  if (!ids.length) return [];
  const [orders, { results }] = await Promise.all([
    printOrders(db, ids, now),
    db
      .prepare(
        `SELECT id,coalesce(${reached("status")},updated,created) since,
          (SELECT json_object('packed',p.packed,'tracking',p.tracking)
            FROM parcel p WHERE p.orderId="order".id AND ${packed}) parcel,
          (SELECT json_object('state',d.state,'barcode',d.barcode,'created',d.created)
            FROM packetaDraft d WHERE d.orderId="order".id) packet
        FROM "order" WHERE id IN (SELECT value FROM json_each(?))`,
      )
      .bind(JSON.stringify(ids))
      .all<{
        id: string;
        since: string;
        parcel: string | null;
        packet: string | null;
      }>(),
  ]);
  const details = new Map(results.map((row) => [row.id, row]));
  const position = new Map(ids.map((id, index) => [id, index]));
  return orders
    .map((order): Parcel => {
      const row = details.get(order.id)!;
      const parcel: { packed: string; tracking: string | null } | null =
        row.parcel && JSON.parse(row.parcel);
      const packet: Packet | null = row.packet && JSON.parse(row.packet);
      const blocked =
        order.hold === "correction"
          ? "correction"
          : order.misprints.length
            ? "reprint"
            : undefined;
      return {
        order,
        blocked,
        // A spoiled print found later means opening the parcel again.
        packed:
          blocked && order.status === "prepared"
            ? null
            : (parcel?.packed ?? null),
        tracking: parcel?.tracking ?? packet?.barcode ?? null,
        packet,
        since: row.since,
      };
    })
    .sort((a, b) => position.get(a.order.id)! - position.get(b.order.id)!);
}

/** Everything ready to leave, and the oldest orders on their way. */
export async function dispatchQueue(
  db: D1Database,
  now = Date.now(),
  { ready = 100, away = 20 } = {},
) {
  const list = (status: string, limit: number) =>
    db
      .prepare(
        `SELECT id FROM "order" WHERE status=? AND ${accepted} ORDER BY created,id LIMIT ?`,
      )
      .bind(status, limit);
  const [prepared, sent, total] = await db.batch<{ id: string; n: number }>([
    list("prepared", ready),
    list("delivery", away),
    db.prepare(
      `SELECT count(*) n FROM "order" WHERE status='delivery' AND ${accepted}`,
    ),
  ]);
  const parcels = await findParcels(
    db,
    [...prepared.results, ...sent.results].map(({ id }) => id),
    now,
  );
  return {
    toPack: parcels.filter(
      ({ order, packed }) => order.status === "prepared" && !packed,
    ),
    packed: parcels.filter(
      ({ order, packed }) => order.status === "prepared" && packed,
    ),
    away: parcels.filter(({ order }) => order.status === "delivery"),
    awayTotal: total.results[0].n,
  };
}

/** The order a scanned or typed code belongs to, whatever state it is in. */
export async function findByCode(db: D1Database, code: string) {
  const text = code.trim().replace(/^#/, "").toUpperCase();
  if (!text || text.length > 60) return null;
  return db
    .prepare(
      `SELECT id FROM "order" WHERE ${accepted} AND (reference=?1
        OR id IN (SELECT orderId FROM packetaDraft WHERE barcode=?1)
        OR id IN (SELECT orderId FROM parcel WHERE upper(tracking)=?1))
      ORDER BY created DESC LIMIT 1`,
    )
    .bind(text)
    .first<string>("id");
}

export async function readyToSend(db: D1Database) {
  return (await db
    .prepare(
      `SELECT count(*) n FROM "order" WHERE status='prepared' AND ${accepted}`,
    )
    .first<number>("n"))!;
}

export async function packParcel(
  db: D1Database,
  orderId: string,
  tracking: string,
  now = Date.now(),
) {
  const number = tracking.trim();
  if (number && !/^[\p{L}\d][\p{L}\d ./-]{2,39}$/u.test(number)) return false;
  const { meta } = await db
    .prepare(
      `INSERT INTO parcel(orderId,packed,tracking)
      SELECT id,?,? FROM "order" WHERE id=? AND ${packable}
      ON CONFLICT(orderId) DO UPDATE SET packed=excluded.packed,tracking=excluded.tracking`,
    )
    .bind(new Date(now).toISOString(), number || null, orderId)
    .run();
  return meta.changes === 1;
}

export async function unpackParcel(db: D1Database, orderId: string) {
  const { meta } = await db
    .prepare(
      `DELETE FROM parcel WHERE orderId=?
      AND EXISTS (SELECT 1 FROM "order" WHERE id=parcel.orderId AND status='prepared')`,
    )
    .bind(orderId)
    .run();
  return meta.changes === 1;
}

export async function trackingNumber(db: D1Database, orderId: string) {
  try {
    return await db
      .prepare(
        `SELECT coalesce((SELECT tracking FROM parcel WHERE orderId=?1),
          (SELECT barcode FROM packetaDraft WHERE orderId=?1)) number`,
      )
      .bind(orderId)
      .first<string>("number");
  } catch {
    // The email matters more than the number in it.
    return null;
  }
}

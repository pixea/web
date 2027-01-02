import { z } from "zod";
import type { MaterialRule } from "./materials";

/** Stock is the last count plus later deliveries minus what was printed since.
 *  Nobody writes off material by hand. */

const quantity = z.number().min(0).max(10_000_000).multipleOf(0.0001);
const material = {
  name: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(24),
};
const request = z.string().min(8).max(64);
const list = <T extends z.ZodRawShape>(shape: T) =>
  z
    .array(z.object({ ...material, ...shape }))
    .min(1)
    .max(200)
    .refine(
      (rows) =>
        new Set(rows.map((row) => materialKey(row as Material))).size ===
        rows.length,
    );
export const stockChange = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("count"), request, items: list({ quantity }) }),
  z.object({
    kind: z.literal("delivery"),
    request,
    items: list({
      quantity: quantity.positive(),
      unitCost: quantity.nullable(),
    }),
  }),
  z.object({
    kind: z.literal("ordered"),
    /** Zero takes the order back. */
    items: list({ quantity }),
  }),
  z.object({
    kind: z.literal("supply"),
    ...material,
    supplier: z.string().trim().max(100),
    leadDays: z.int().min(0).max(180),
    pack: quantity.positive().nullable(),
  }),
]);
export type StockChange = z.infer<typeof stockChange>;
export type Material = { name: string; unit: string };
export const materialKey = ({ name, unit }: Material) =>
  JSON.stringify([name, unit]);

const day = 86_400_000;
const window = 28;

type Use = Material & {
  /** Printed since the last count. */
  since: number;
  /** Printed in the last four weeks. */
  recent: number;
  first: string | null;
  /** Needed for accepted orders nobody has started to print. */
  reserved: number;
};
export type StockRow = Material & {
  products: { id: string; name: { sk: string; en: string } }[];
  /** Nothing until somebody counts it. */
  remaining: number | null;
  counted: string | null;
  reserved: number;
  weekly: number;
  /** Days until it runs out, or nothing when it isn't being used. */
  days: number | null;
  unitCost: number | null;
  supplier: string;
  leadDays: number;
  pack: number | null;
  ordered: number | null;
  orderedAt: number | null;
  low: boolean;
  /** How much to order now. */
  buy: number;
};

/** Material of one order item and when it was printed. Orders moved along by
 *  hand have no print job, so their next step tells the time. */
const uses = `
  WITH line AS (
    SELECT o.id orderId,o.status,o.cancelledAt,json_extract(r.value,'$.itemId') itemId,
      json_extract(r.value,'$.entries') entries,
      -- Staff corrections already include spoiled prints.
      EXISTS (SELECT 1 FROM json_each(coalesce(o.materialEstimates,'[]')) e
        WHERE json_extract(e.value,'$.itemId')=json_extract(r.value,'$.itemId')
          AND json_extract(e.value,'$.entries')=json_extract(r.value,'$.entries')) estimated,
      coalesce(
        (SELECT j.started FROM printJob j WHERE j.orderId=o.id
          AND j.itemId=json_extract(r.value,'$.itemId')),
        CASE WHEN o.status NOT IN ('new','processed') THEN
          (SELECT min(q.created) FROM outbox q WHERE q.orderId=o.id AND q.staff=0
            AND q.status IN ('prepared','delivery','delivered')) END) at
    FROM "order" o JOIN json_each(coalesce(o.materialActuals,o.materialEstimates)) r
    WHERE o.reference IS NOT NULL AND o.snapshot IS NOT NULL
  ), spoiled AS (
    SELECT l.entries,m.created at,
      m.copies*1.0/max(1,json_extract(s.value,'$.quantity')*CASE
        WHEN m.photo IS NULL OR json_extract(s.value,'$.perPhoto') THEN 1
        ELSE max(1,json_array_length(s.value,'$.item.files.items')) END) share
    FROM misprint m
    JOIN line l ON l.orderId=m.orderId AND l.itemId=m.itemId AND l.estimated
    JOIN "order" o ON o.id=m.orderId
    JOIN json_each(o.snapshot,'$.lines') s ON json_extract(s.value,'$.item.id')=m.itemId
  ), used AS (
    SELECT trim(json_extract(e.value,'$.name')) name,trim(json_extract(e.value,'$.unit')) unit,
      json_extract(e.value,'$.quantity') quantity,json_extract(e.value,'$.unitCost') unitCost,
      l.at,l.at IS NULL AND l.cancelledAt IS NULL AND l.status IN ('new','processed') reserved,
      CASE WHEN l.at IS NOT NULL THEN l.cancelledAt END cancelled,0 spoiled
    FROM line l JOIN json_each(l.entries) e
    UNION ALL
    SELECT trim(json_extract(e.value,'$.name')),trim(json_extract(e.value,'$.unit')),
      json_extract(e.value,'$.quantity')*p.share,json_extract(e.value,'$.unitCost'),
      p.at,0,NULL,1
    FROM spoiled p JOIN json_each(p.entries) e
  )`;
const counts = `SELECT * FROM stockMove WHERE id IN
  (SELECT max(id) FROM stockMove WHERE kind='count' GROUP BY name,unit)`;

const round = (value: number) => Math.round(value * 10_000) / 10_000;

/** When it runs out, and how much to buy for four weeks past the delivery. */
export function forecast({
  remaining,
  reserved,
  recent,
  first,
  leadDays,
  pack,
  ordered,
  now,
}: {
  remaining: number | null;
  reserved: number;
  recent: number;
  first: number | null;
  leadDays: number;
  pack: number | null;
  ordered: number | null;
  now: number;
}) {
  // A shop that has just started has less than four weeks to go by.
  const span = Math.min(
    window,
    Math.max(7, first === null ? 7 : (now - first) / day),
  );
  const daily = recent / span;
  const weekly = round(daily * 7);
  if (remaining === null) return { weekly, days: null, low: false, buy: 0 };
  const free = remaining - reserved;
  const days = daily
    ? Math.max(0, Math.floor(free / daily))
    : free < 0
      ? 0
      : null;
  const low = free < 0 || (days !== null && days <= leadDays + 3);
  const missing = low ? daily * (leadDays + window) - free - (ordered ?? 0) : 0;
  const buy =
    missing <= 0
      ? 0
      : pack
        ? round(Math.ceil(round(missing / pack)) * pack)
        : round(missing);
  return { weekly, days, low, buy };
}

export async function stockReport(
  db: D1Database,
  now = Date.now(),
): Promise<StockRow[]> {
  const [usage, counted, delivered, supply, products, prices] = await db.batch([
    db
      .prepare(
        `${uses} SELECT u.name,u.unit,
          coalesce(sum(CASE WHEN u.at>c.at THEN quantity END),0) since,
          coalesce(sum(CASE WHEN u.at>=? THEN quantity END),0) recent,
          min(u.at) first,coalesce(sum(CASE WHEN reserved THEN quantity END),0) reserved
        FROM used u LEFT JOIN (SELECT name,unit,at FROM (${counts})) c
          ON c.name=u.name AND c.unit=u.unit GROUP BY u.name,u.unit`,
      )
      .bind(new Date(now - window * day).toISOString()),
    db.prepare(counts),
    db.prepare(
      `SELECT m.name,m.unit,sum(m.quantity) quantity FROM stockMove m
      JOIN (${counts}) c ON c.name=m.name AND c.unit=m.unit
      WHERE m.kind='delivery' AND m.id>c.id GROUP BY m.name,m.unit`,
    ),
    db.prepare("SELECT * FROM supply"),
    db.prepare(
      `SELECT id,name,materialRules rules FROM product
      WHERE status='active' AND materialRules IS NOT NULL ORDER BY id`,
    ),
    db.prepare(
      `SELECT name,unit,unitCost FROM stockMove WHERE id IN (SELECT max(id) FROM stockMove
      WHERE kind='delivery' AND unitCost IS NOT NULL GROUP BY name,unit)`,
    ),
  ]);
  const index = <T extends object>(results: unknown[]) =>
    new Map(
      (results as (Material & T)[]).map((row) => [materialKey(row), row]),
    );
  const used = index<Use>(usage.results);
  const count = index<{ quantity: number; at: string }>(counted.results);
  const delivery = index<{ quantity: number }>(delivered.results);
  const known = index<
    Pick<StockRow, "supplier" | "leadDays" | "pack" | "ordered" | "orderedAt">
  >(supply.results);
  const price = index<{ unitCost: number }>(prices.results);
  const listed = new Map<
    string,
    Material & { products: StockRow["products"]; unitCost: number }
  >();
  for (const row of products.results as {
    id: string;
    name: string;
    rules: string;
  }[]) {
    const name = JSON.parse(row.name);
    for (const rule of (JSON.parse(row.rules) ?? []) as MaterialRule[]) {
      const item = { name: rule.name.trim(), unit: rule.unit.trim() };
      const key = materialKey(item);
      const entry = listed.get(key) ?? {
        ...item,
        products: [],
        unitCost: rule.unitCost,
      };
      if (!entry.products.some(({ id }) => id === row.id))
        entry.products.push({ id: row.id, name });
      listed.set(key, entry);
    }
  }
  const keys = new Set([
    ...listed.keys(),
    ...count.keys(),
    ...[...used].filter(([, u]) => u.recent || u.reserved).map(([key]) => key),
  ]);
  return [...keys]
    .map((key) => {
      const [name, unit] = JSON.parse(key) as [string, string];
      const use = used.get(key);
      const last = count.get(key);
      const about = known.get(key);
      const remaining = last
        ? round(
            last.quantity +
              (delivery.get(key)?.quantity ?? 0) -
              (use?.since ?? 0),
          )
        : null;
      const leadDays = about?.leadDays ?? 7;
      const pack = about?.pack ?? null;
      const ordered = about?.ordered ?? null;
      const reserved = round(use?.reserved ?? 0);
      return {
        name,
        unit,
        products: listed.get(key)?.products ?? [],
        remaining,
        counted: last?.at ?? null,
        reserved,
        unitCost: price.get(key)?.unitCost ?? listed.get(key)?.unitCost ?? null,
        supplier: about?.supplier ?? "",
        leadDays,
        pack,
        ordered,
        orderedAt: about?.orderedAt ?? null,
        ...forecast({
          remaining,
          reserved,
          recent: use?.recent ?? 0,
          first: use?.first ? Date.parse(use.first) : null,
          leadDays,
          pack,
          ordered,
          now,
        }),
      };
    })
    .filter(
      (row) =>
        row.products.length ||
        row.remaining ||
        row.reserved ||
        row.weekly ||
        row.ordered,
    )
    .sort(
      (a, b) =>
        Number(b.low) - Number(a.low) ||
        (a.days ?? Infinity) - (b.days ?? Infinity) ||
        a.name.localeCompare(b.name, "sk"),
    );
}

/** How many materials have to be ordered. */
export async function runningLow(db: D1Database, now = Date.now()) {
  // Most of the work is for nothing until somebody counts the stock.
  if (!(await db.prepare("SELECT 1 FROM stockMove LIMIT 1").first())) return 0;
  return (await stockReport(db, now)).filter(({ low, buy }) => low && buy > 0)
    .length;
}

/** Thrown away in a period: spoiled prints and orders cancelled once their
 *  printing had started. */
export async function wasted(db: D1Database, from: number, to: number) {
  const iso = (time: number) => new Date(time).toISOString();
  return (await db
    .prepare(
      `${uses} SELECT
        coalesce(sum(CASE WHEN spoiled AND at>=? AND at<? THEN round(quantity*unitCost*100) END),0) spoiled,
        coalesce(sum(CASE WHEN cancelled>=? AND cancelled<? THEN round(quantity*unitCost*100) END),0) cancelled,
        (SELECT count(*) FROM misprint WHERE created>=? AND created<?) prints
      FROM used`,
    )
    .bind(iso(from), iso(to), from, to, iso(from), iso(to))
    .first<{ spoiled: number; cancelled: number; prints: number }>())!;
}

export type Move = Material & {
  id: number;
  kind: "count" | "delivery";
  quantity: number;
  at: string;
  by: string | null;
};
export const stockHistory = async (db: D1Database, limit = 20) =>
  (
    await db
      .prepare(
        `SELECT m.id,m.name,m.unit,m.kind,m.quantity,m.at,coalesce(u.name,u.email) by
        FROM stockMove m LEFT JOIN user u ON u.id=m.changedBy ORDER BY m.id DESC LIMIT ?`,
      )
      .bind(limit)
      .all<Move>()
  ).results;

export async function changeStock(
  db: D1Database,
  input: unknown,
  userId: string,
  now = Date.now(),
) {
  const parsed = stockChange.safeParse(input);
  if (!parsed.success) return false;
  const change = parsed.data;
  if (change.kind === "supply") {
    const { name, unit, supplier, leadDays, pack } = change;
    await db
      .prepare(
        `INSERT INTO supply(name,unit,supplier,leadDays,pack) VALUES(?,?,?,?,?)
        ON CONFLICT(name,unit) DO UPDATE SET supplier=excluded.supplier,
          leadDays=excluded.leadDays,pack=excluded.pack`,
      )
      .bind(name, unit, supplier, leadDays, pack)
      .run();
    return true;
  }
  if (change.kind === "ordered") {
    await db.batch(
      change.items.map(({ name, unit, quantity }) =>
        db
          .prepare(
            `INSERT INTO supply(name,unit,ordered,orderedAt) VALUES(?1,?2,nullif(?3,0),?4)
            ON CONFLICT(name,unit) DO UPDATE SET ordered=excluded.ordered,
              orderedAt=CASE WHEN ?3=0 THEN NULL ELSE ?4 END`,
          )
          .bind(name, unit, quantity, now),
      ),
    );
    return true;
  }
  const { kind, request } = change;
  const at = new Date(now).toISOString();
  await db.batch(
    change.items.flatMap((item) => {
      const { name, unit, quantity } = item;
      const write = db
        .prepare(
          `INSERT OR IGNORE INTO stockMove(request,name,unit,kind,quantity,unitCost,at,changedBy)
          VALUES(?,?,?,?,?,?,?,?)`,
        )
        .bind(
          request,
          name,
          unit,
          kind,
          quantity,
          "unitCost" in item ? (item.unitCost as number | null) : null,
          at,
          userId,
        );
      return kind === "count"
        ? [write]
        : [
            write,
            // A part may still be on its way.
            db
              .prepare(
                `UPDATE supply SET
                  ordered=CASE WHEN ordered>?1 THEN ordered-?1 END,
                  orderedAt=CASE WHEN ordered>?1 THEN orderedAt END
                WHERE name=?2 AND unit=?3 AND changes()=1`,
              )
              .bind(quantity, name, unit),
          ];
    }),
  );
  return true;
}

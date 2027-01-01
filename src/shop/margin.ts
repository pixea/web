import { DateTime } from "luxon";
import type { Locales } from "@/i18n/locales";

const zone = "Europe/Bratislava";
export const pageSize = 40;

type Filter = {
  from?: string;
  to?: string;
  product?: string;
  missing?: string;
  waste?: string;
  page?: string;
};
export type MarginRow = {
  kind: "product" | "order" | "total";
  id: string;
  label: string;
  supplied: string;
  items: number;
  revenue: number | null;
  correction: number | null;
  unmatched: number;
  estimated: number | null;
  estimates: number;
  legacy: number;
  actual: number | null;
  recorded: number;
};

type WasteRow = {
  kind: "product" | "order" | "total";
  id: string;
  label: string;
  cancelledAt: number;
  jobs: number;
  actual: number;
};

export function margin(row: MarginRow) {
  if (row.recorded !== row.items || row.actual === null || row.revenue === null)
    return null;
  const cents = row.revenue - row.actual;
  return { cents, ratio: row.revenue > 0 ? cents / row.revenue : null };
}

function day(input: unknown) {
  if (typeof input !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(input)) return;
  const date = DateTime.fromISO(input, { zone });
  if (date.isValid) return date;
}

const costs = `
  count(*) items, sum(estimate) estimated, count(estimate) estimates,
  sum(legacy) legacy, sum(actual) actual, count(actual) recorded`;
const totals = `
  coalesce(sum(items),0) items,
  CASE WHEN count(*)=count(revenue) THEN sum(revenue) END revenue,
  CASE WHEN count(*)=count(revenue) THEN sum(revenue-original) END correction,
  sum(unmatched) unmatched,
  sum(estimated) estimated, sum(estimates) estimates,
  sum(legacy) legacy, sum(actual) actual, sum(recorded) recorded`;

function usage(field: "materialActuals" | "materialEstimates") {
  return `(SELECT CASE WHEN count(*)=1 AND json_type(m.value,'$.cents')='integer'
    AND json_extract(m.value,'$.cents')>=0 THEN json_extract(m.value,'$.cents') END
    FROM json_each(o.${field}) m
    WHERE json_extract(m.value,'$.itemId')=json_extract(l.value,'$.item.id'))`;
}

const sales = `
  WITH supplies AS MATERIALIZED (
    SELECT i.id invoice, i.orderId, i.supplyDate supplied, i.grossCents gross,
      json_extract(i.snapshot,'$.lines') billed, json_extract(i.snapshot,'$.locale') locale
    FROM invoice i WHERE i.kind='supply' AND i.supplyDate BETWEEN ? AND ?
  ), positions AS MATERIALIZED (
    SELECT o.id, o.reference, s.invoice, s.supplied, s.gross,
      json_extract(l.value,'$.item.id') item,
      count(*) OVER (PARTITION BY o.id,json_extract(l.value,'$.item.id')) duplicates,
      json_extract(l.value,'$.item.productId') product,
      json_extract(l.value,?) name,
      json_extract(s.billed,'$['||l.key||'].grossCents') billed,
      json_extract(l.value,'$.cents') accepted,
      json_extract(s.billed,'$['||l.key||'].quantity') IS NOT json_extract(l.value,'$.quantity')
      OR json_extract(s.billed,'$['||l.key||'].discountCents') IS NOT
        coalesce(json_extract(l.value,'$.beforeReward')-json_extract(l.value,'$.cents'),0)
          +coalesce(json_extract(l.value,'$.galleryDiscountCents'),0)
      OR json_extract(s.billed,'$['||l.key||'].label') IS NOT
        trim(json_extract(l.value,'$.name.'||s.locale))||' · '||
        json_extract(l.value,'$.item.size.dimensions[0]')||' × '||
        json_extract(l.value,'$.item.size.dimensions[1]')||' mm'||
        coalesce((SELECT ' · '||group_concat(trim(value),' · ') FROM json_each(l.value,'$.options.'||s.locale)),'')
        positionMismatch,
      json_extract(o.snapshot,'$.deliveryFee') delivery, json_extract(o.snapshot,'$.paymentFee') payment,
      ${usage("materialEstimates")} estimate, o.materialEstimates IS NULL legacy,
      ${usage("materialActuals")} actual
    FROM supplies s JOIN "order" o ON o.id=s.orderId
    LEFT JOIN json_each(o.snapshot,'$.lines') l
  ), notes AS MATERIALIZED (
    SELECT s.invoice, c.id, c.grossCents credit,
      CASE WHEN json_type(c.snapshot,'$.allocation') IS NOT NULL
        THEN c.snapshot->'$.allocation' END allocation
    FROM supplies s JOIN invoice c ON c.originalId=s.invoice
    WHERE c.kind='correction' AND c.orderId=s.orderId
  ), parts AS MATERIALIZED (
    SELECT n.invoice,n.id,
      CASE WHEN a.type='object' THEN json_extract(a.value,'$.itemId') END item,
      CASE WHEN a.type='object' THEN json_extract(a.value,'$.productId') END product,
      CASE WHEN a.type='object' THEN json_extract(a.value,'$.cents') END cents
    FROM notes n JOIN json_each(n.allocation,'$.products') a
  ), checked AS (
    SELECT n.invoice,n.id,n.credit,n.allocation IS NULL unallocated,
      json_extract(n.allocation,'$.deliveryCents') deliveryCredit,
      json_extract(n.allocation,'$.paymentCents') paymentCredit,
      coalesce(sum(a.cents),0) productCredit,
      json_extract(n.allocation,'$.version') IS NOT 1
        OR json_type(n.allocation,'$.products') IS NOT 'array'
        OR count(a.id)<>count(DISTINCT a.item)
        OR count(a.id)<>count(p.item)
        OR max(a.id IS NOT NULL AND (typeof(a.cents)<>'integer' OR a.cents<=0)) invalid
    FROM notes n LEFT JOIN parts a ON a.id=n.id
    LEFT JOIN positions p ON p.invoice=n.invoice AND p.item=a.item AND p.product=a.product
    GROUP BY n.id
  ), reductions AS (
    SELECT invoice,sum(credit) correction,sum(iif(unallocated,credit,0)) unassigned,
      sum(deliveryCredit) deliveryCredit,sum(paymentCredit) paymentCredit,
      max(credit>=0 OR (NOT unallocated AND
        (invalid OR typeof(deliveryCredit)<>'integer' OR typeof(paymentCredit)<>'integer'
        OR deliveryCredit<0 OR paymentCredit<0 OR productCredit+deliveryCredit+paymentCredit<>-credit))) invalid
    FROM checked GROUP BY invoice
  ), corrected AS (
    SELECT p.*,coalesce(r.correction,0) correction,coalesce(r.unassigned,0) unassigned,
      p.delivery-coalesce(r.deliveryCredit,0) deliveryNet,
      p.payment-coalesce(r.paymentCredit,0) paymentNet,
      p.billed-coalesce(a.cents,0) net,coalesce(r.invalid,0) invalid
    FROM positions p LEFT JOIN reductions r USING(invoice)
    LEFT JOIN (SELECT invoice,item,sum(cents) cents FROM parts GROUP BY invoice,item) a USING(invoice,item)
  ), lines AS MATERIALIZED (
    SELECT *, sum(net) OVER job merchandise,
      max(positionMismatch OR duplicates>1 OR item IS NULL OR product IS NULL OR name IS NULL OR
        billed IS NULL OR billed IS NOT accepted OR net<0 OR deliveryNet<0 OR paymentNet<0
        OR invalid) OVER job mismatch
    FROM corrected WINDOW job AS (PARTITION BY id)
  ), groups AS (
    SELECT 'product' kind, product id,coalesce(max(name),product) label,supplied,gross,deliveryNet,paymentNet,
      correction,unassigned,sum(billed) original,sum(net) amount,merchandise,mismatch,${costs}
    FROM lines WHERE product IS NOT NULL GROUP BY lines.id,product
    UNION ALL
    SELECT 'order',id,reference,supplied,gross,deliveryNet,paymentNet,
      correction,unassigned,sum(billed),sum(net),merchandise,mismatch,${costs}
    FROM lines WHERE ?='' OR product=? GROUP BY id
  ), reconciled AS (
    SELECT *, mismatch OR gross+correction<0 OR
      gross+correction IS NOT merchandise+deliveryNet+paymentNet+unassigned unmatched
    FROM groups
  ), adjusted AS (
    SELECT *,CASE
      WHEN unmatched THEN NULL
      WHEN unassigned=0 THEN amount
      WHEN amount=0 OR gross+correction=0 THEN 0
      WHEN deliveryNet+paymentNet=0 AND amount=merchandise THEN amount+unassigned
    END revenue
    FROM reconciled
  ), jobs AS (
    SELECT kind,id,label,supplied,items,revenue,revenue-original correction,unmatched,
      estimated,estimates,legacy,actual,recorded
    FROM adjusted WHERE kind='order' AND (?=0 OR recorded<items)
    -- The lowest margin first, then what can't be worked out yet.
    ORDER BY recorded<items OR coalesce(revenue,0)<=0,
      iif(recorded=items AND revenue>0,1.0*(revenue-actual)/revenue,NULL),supplied DESC,id DESC LIMIT ? OFFSET ?
  )
  SELECT 'product' kind,id,max(label) label,max(supplied) supplied,${totals}
    FROM adjusted WHERE kind='product' GROUP BY id
  UNION ALL SELECT 'total','','','',${totals} FROM adjusted WHERE kind='order'
  UNION ALL SELECT * FROM jobs`;

const waste = `
  WITH lines AS (
    SELECT o.id, o.reference, o.cancelledAt, json_extract(l.value,'$.item.productId') product,
      json_extract(l.value,?) name, ${usage("materialActuals")} actual
    FROM "order" o JOIN json_each(o.snapshot,'$.lines') l
    WHERE o.cancelledAt>=? AND o.cancelledAt<? AND o.materialActuals IS NOT NULL
      AND NOT EXISTS(SELECT 1 FROM invoice i WHERE i.orderId=o.id AND i.kind='supply')
  ), recorded AS MATERIALIZED (
    SELECT * FROM lines WHERE actual IS NOT NULL
  ), selection AS (
    SELECT * FROM recorded WHERE ?='' OR product=?
  ), jobs AS (
    SELECT 'order' kind,id,reference label,cancelledAt,1 jobs,sum(actual) actual
    FROM selection GROUP BY id ORDER BY cancelledAt DESC,id DESC LIMIT ? OFFSET ?
  )
  SELECT 'product' kind,product id,coalesce(max(name),product) label,max(cancelledAt) cancelledAt,
    count(DISTINCT id) jobs,sum(actual) actual FROM recorded GROUP BY product
  UNION ALL SELECT 'total','','',0,count(DISTINCT id),coalesce(sum(actual),0) FROM selection
  UNION ALL SELECT * FROM jobs`;

export async function marginReport(
  db: D1Database,
  locale: Locales,
  filter: Filter,
) {
  const today = DateTime.now().setZone(zone);
  const from =
    filter.from === undefined ? today.startOf("month") : day(filter.from);
  const to = filter.to === undefined ? today.startOf("day") : day(filter.to);
  const product = typeof filter.product === "string" ? filter.product : "";
  const showWaste = filter.waste === "1";
  const missing = !showWaste && filter.missing === "1";
  const page =
    typeof filter.page === "string" && /^[1-9]\d{0,6}$/.test(filter.page)
      ? Number(filter.page)
      : 1;
  if (!from || !to || from > to) return;
  const name = "$.name." + locale;
  const offset = (page - 1) * pageSize;
  const [results, usage] = await db.batch<MarginRow | WasteRow>([
    db
      .prepare(sales)
      .bind(
        from.toISODate(),
        to.toISODate(),
        name,
        product,
        product,
        Number(missing),
        showWaste ? 0 : pageSize + 1,
        offset,
      ),
    db
      .prepare(waste)
      .bind(
        name,
        from.toMillis(),
        to.plus({ days: 1 }).toMillis(),
        product,
        product,
        showWaste ? pageSize + 1 : 0,
        offset,
      ),
  ]);
  const rows = results.results as MarginRow[];
  const unused = usage.results as WasteRow[];
  const products = rows.filter((row) => row.kind === "product");
  const options = new Map(
    [...unused, ...products]
      .filter((row) => row.kind === "product")
      .map((row) => [row.id, row.label]),
  );
  return {
    filter: { from: from.toISODate()!, to: to.toISODate()!, product },
    missing,
    page,
    showWaste,
    options: [...options].sort((a, b) => a[1].localeCompare(b[1], locale)),
    products: products.sort((a, b) => a.label.localeCompare(b.label, locale)),
    total: rows.find((row) => row.kind === "total")!,
    orders: rows.filter((row) => row.kind === "order"),
    waste: unused.find((row) => row.kind === "total")!,
    cancelled: unused.filter((row) => row.kind === "order"),
  };
}

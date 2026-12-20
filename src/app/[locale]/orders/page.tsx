import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { Button } from "@radix-ui/themes";
import { asc } from "drizzle-orm";
import db from "@/db";
import { orders } from "@/db/schema";
import { auth } from "@/auth";
import { labels } from "@/shop/labels";
import { statuses } from "@/shop/model";
import type { Locales } from "@/i18n/locales";
import { money, margin, materialCost } from "@/shop/pricing";
import { saveReward } from "./actions";

export default async function Queue({
  searchParams,
}: {
  searchParams: Promise<{ from?: string; to?: string; product?: string }>;
}) {
  const locale = (await getLocale()) as Locales,
    t = labels[locale];
  const path = locale === "sk" ? "/sk/objednavky" : "/en/orders";
  if ((await auth())?.user.role !== "admin")
    redirect("/" + locale + "/auth?redirect=" + encodeURIComponent(path));
  const all = await db()
    .select()
    .from(orders)
    .orderBy(asc(orders.created), asc(orders.id));
  const list = all.filter((o) => o.snapshot.lines);
  const config = await db().query.settings.findFirst();
  const { from, to, product } = await searchParams;
  const revenue = list
    .filter(
      (o) =>
        (!from || o.created >= from) && (!to || o.created.slice(0, 10) <= to),
    )
    .flatMap((o) =>
      o.snapshot.lines.map((l) => ({
        id: l.item.productId,
        name: l.name[locale],
        order: o.reference,
        revenue: l.price - l.discount,
        cost: l.actual ? materialCost(l.actual) : null,
        estimate: l.estimated,
      })),
    );
  const products = new Map(revenue.map((l) => [l.id, l.name]));
  const selected = revenue.filter((l) => !product || product === l.id);
  function report(name: string, rows: typeof revenue) {
    const m = margin(rows),
      estimate = margin(rows.map((r) => ({ ...r, cost: r.estimate })));
    return (
      <tr key={name}>
        {[
          name,
          money(m.revenue),
          estimate.cost === null ? "Incomplete" : money(estimate.cost),
          m.cost === null ? "Incomplete" : money(m.cost),
          m.amount === null ? "—" : money(m.amount),
          m.percent === null ? "—" : m.percent.toFixed(1) + "%",
        ].map((v, i) => (
          <td key={i} className="p-3 border-b border-gray-6">
            {v}
          </td>
        ))}
      </tr>
    );
  }
  return (
    <div className="shop max-w-6xl">
      <h1>{locale === "sk" ? "Objednávky" : "Orders"}</h1>
      {!all.length && <p>No orders yet.</p>}
      {all
        .filter((o) => !o.snapshot.lines)
        .map((o) => (
          <div key={o.id}>
            Legacy order · {o.id} · {o.email} · {o.created} · {o.itemsSummary}
          </div>
        ))}
      {statuses.map((status) => {
        const group = list.filter((o) => o.status === status);
        if (!group.length) return null;
        const body = group.map((o) => (
          <a
            key={o.id}
            href={path + "/" + o.id}
            className="shop-row py-3 border-b border-gray-6"
          >
            <b>#{o.reference}</b>
            <span>{o.created} UTC</span>
            <span>{o.snapshot.checkout.name}</span>
            <span>
              {t[o.snapshot.checkout.payment]} ·{" "}
              {o.paid
                ? t.paid
                : o.snapshot.checkout.payment === "cod"
                  ? t.cod
                  : t.await}
            </span>
            <b>{money(o.total, locale)}</b>
          </a>
        ));
        return (
          <section className="shop-panel" key={status}>
            <h2>
              {t.status[status]} · {group.length}
            </h2>
            {status === "delivered" ? (
              <details>
                <summary>History</summary>
                {body}
              </details>
            ) : (
              body
            )}
          </section>
        );
      })}
      <section className="shop-panel">
        <h2>Margin after materials</h2>
        <p>Product sales after discounts, excluding delivery. Dates in UTC.</p>
        <form className="shop-fields items-end">
          <label>
            From
            <input type="date" name="from" defaultValue={from} />
          </label>
          <label>
            To
            <input type="date" name="to" defaultValue={to} />
          </label>
          <label>
            Product
            <select name="product" defaultValue={product}>
              <option value="">All</option>
              {[...products].map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          </label>
          <Button>Compare</Button>
        </form>
        <div className="overflow-auto">
          <table className="text-left w-full">
            <thead>
              <tr>
                {[
                  "Product / Order",
                  "Revenue",
                  "Estimate",
                  "Actual",
                  "Margin",
                  "%",
                ].map((h) => (
                  <th className="p-3" key={h}>
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {report("Total", selected)}
              {[...products]
                .filter(([id]) => !product || product === id)
                .map(([id, name]) =>
                  report(
                    name,
                    selected.filter((l) => l.id === id),
                  ),
                )}
              {[...new Set(selected.map((l) => l.order))].map((ref) =>
                report(
                  "#" + ref,
                  selected.filter((l) => l.order === ref),
                ),
              )}
            </tbody>
          </table>
        </div>
      </section>
      <form className="shop-panel" action={saveReward}>
        <h2>Feedback rewards</h2>
        <label>
          Percentage · one fixed value or several separated by commas for a
          random draw. Leave blank to disable.
          <input
            name="values"
            placeholder="5, 10"
            defaultValue={config?.reward.values.join(", ")}
          />
        </label>
        <label>
          Earn on orders above this EUR total
          <input
            name="threshold"
            type="number"
            step=".01"
            min={0}
            required
            defaultValue={(config?.reward.threshold ?? 0) / 100}
          />
        </label>
        <Button>Save rewards</Button>
      </form>
    </div>
  );
}

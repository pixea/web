import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Button } from "@radix-ui/themes";
import { and, eq } from "drizzle-orm";
import db from "@/db";
import { feedback, messages } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { labels } from "@/shop/labels";
import { Receipt } from "@/shop/receipt";
import { readOrder } from "@/shop/orders";
import { statuses } from "@/shop/model";
import { money, margin, materialCost } from "@/shop/pricing";
import { changeOrder, retry } from "../actions";
import Materials from "./materials";

export default async function Detail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const order = await readOrder(id, true);
  if (!order) notFound();
  const locale = (await getLocale()) as Locales,
    t = labels[locale];
  const response = await db().query.feedback.findFirst({
    where: eq(feedback.orderId, id),
  });
  const delayed = await db().query.messages.findFirst({
    where: and(eq(messages.orderId, id), eq(messages.sent, false)),
  });
  const final = order.status === "delivered";
  const actual = margin(
    order.snapshot.lines.map((l) => ({
      revenue: l.price - l.discount,
      cost: l.actual ? materialCost(l.actual) : null,
    })),
  );
  const estimate = margin(
    order.snapshot.lines.map((l) => ({
      revenue: l.price - l.discount,
      cost: l.estimated,
    })),
  );
  return (
    <div className="shop max-w-5xl">
      <a href={locale === "sk" ? "/sk/objednavky" : "/en/orders"}>← Orders</a>
      <Receipt order={order} locale={locale} staff />
      {delayed && (
        <form action={retry.bind(null, id)}>
          Pending notifications · <Button>Retry delivery</Button>
        </form>
      )}
      <form
        className="shop-panel"
        action={changeOrder.bind(null, id, order.revision)}
      >
        <div className="shop-fields">
          <label>
            Status
            <select name="status" defaultValue={order.status}>
              {statuses
                .filter((s) => !final || s === order.status)
                .map((s) => (
                  <option key={s} value={s}>
                    {t.status[s]}
                  </option>
                ))}
            </select>
          </label>
          <label className="shop-radio">
            <input name="paid" type="checkbox" defaultChecked={order.paid} />
            {order.snapshot.checkout.payment === "cod"
              ? "Collected on delivery"
              : "Transfer received"}
          </label>
        </div>
        <label>
          Note to customer
          <textarea name="note" maxLength={2000} />
        </label>
        <p>Saving a new status or note sends one email to {order.email}.</p>
        <Button>Save changes</Button>
      </form>
      {response && (
        <div className="shop-panel">
          <h2>Feedback · {response.rating}/5</h2>
          {response.message}
          <p>Reward · {response.percent}%</p>
        </div>
      )}
      <h2>
        Materials ·{" "}
        {estimate.cost === null
          ? "Estimate incomplete"
          : money(estimate.cost) + " estimated"}{" "}
        ·{" "}
        {actual.cost === null
          ? "Actual costs incomplete"
          : money(actual.cost) + " actual"}
      </h2>
      {order.snapshot.lines.map((l, i) => (
        <section className="shop-panel" key={l.id}>
          <h2>
            #{i + 1} {l.name[locale]} ·{" "}
            {l.estimated === null
              ? "Missing estimate"
              : money(l.estimated) + " estimated"}
          </h2>
          <p>
            {l.actual
              ? "Actual cost · " + money(materialCost(l.actual))
              : "Actual usage unconfirmed"}
          </p>
          <Materials
            items={l.actual ?? l.materials}
            order={id}
            line={l.id}
            revision={order.revision}
          />
        </section>
      ))}
    </div>
  );
}

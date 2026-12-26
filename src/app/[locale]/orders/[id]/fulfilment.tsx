import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { eq, and, isNull } from "drizzle-orm";
import { Button, TextArea } from "@radix-ui/themes";
import { auth } from "@/auth";
import getDb from "@/db";
import { outbox } from "@/db/schema";
import { findOrder, type AcceptedOrder } from "@/shop/orders";
import { cancellationId, flush } from "@/shop/mail";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";

const sequence = [
  "new",
  "processed",
  "prepared",
  "delivery",
  "delivered",
] as const;

async function update(id: string, revision: number, form: FormData) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  const order = await findOrder(id);
  const note = String(form.get("note") ?? "").trim();
  const status = sequence.find((s) => s === form.get("status"));
  if (
    !order ||
    !status ||
    order.revision !== revision ||
    order.status === "delivered" ||
    note.length > 2000
  )
    return;
  if (
    sequence.indexOf(status) < sequence.indexOf(order.status) ||
    (!note && status === order.status)
  )
    return;
  const db = getDb().$client;
  const [changed] = await db.batch([
    db
      .prepare(
        `UPDATE "order" SET photoExpires=CASE WHEN ?='delivered' THEN ? ELSE photoExpires END,status=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND cancelledAt IS NULL`,
      )
      .bind(
        status,
        Date.now() + 60 * 86400000,
        status,
        new Date().toISOString(),
        id,
        revision,
      ),
    db
      .prepare(
        `INSERT INTO outbox (id,orderId,staff,status,revision,note)
      SELECT ?,id,0,status,revision,? FROM "order" WHERE id=? AND changes()=1`,
      )
      .bind(crypto.randomUUID(), note || null, id),
  ]);
  if (changed.meta.changes) await flush(id);
  revalidatePath("/[locale]/orders", "layout");
}

async function resend(id: string) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  await flush(id);
  revalidatePath("/[locale]/orders/[id]", "page");
}

export default async function Fulfilment({ order }: { order: AcceptedOrder }) {
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const { status } = copy[locale];
  const pending = await getDb()
    .select({ staff: outbox.staff })
    .from(outbox)
    .where(
      and(
        eq(outbox.orderId, order.id),
        isNull(outbox.sent),
        order.cancelledAt ? eq(outbox.id, cancellationId(order.id)) : undefined,
      ),
    );
  const closed = order.status === "delivered" || !!order.cancelledAt;
  if (!pending.length && closed) return null;
  return (
    <section className="space-y-4 border-t border-gray-6 pt-5">
      {!closed && (
        <form
          className="grid gap-3"
          action={update.bind(null, order.id, order.revision)}
        >
          <label className="grid gap-2 text-lg font-semibold">
            {sk ? "Stav objednávky" : "Order status"}
            <select
              className="min-w-0 rounded-3 border border-gray-7 px-3 py-2 text-base font-normal bg-panel-solid"
              name="status"
              defaultValue={order.status}
            >
              {sequence.slice(sequence.indexOf(order.status)).map((s) => (
                <option key={s} value={s}>
                  {status[s]}
                </option>
              ))}
            </select>
          </label>
          <label className="grid gap-2 text-sm font-medium">
            {sk
              ? "Správa pre zákazníka (nepovinné)"
              : "Message to customer (optional)"}
            <TextArea size="3" rows={3} name="note" maxLength={2000} />
          </label>
          <p className="break-words text-sm text-gray-11">
            {sk
              ? "Zmenu stavu aj správu pošleme na"
              : "Status changes and messages will be emailed to"}{" "}
            {order.email}.
          </p>
          <Button size="3" type="submit">
            <PaperAirplaneIcon className="size-4" />
            {sk ? "Uložiť a poslať e-mail" : "Save and email customer"}
          </Button>
        </form>
      )}
      {pending.length > 0 && (
        <form
          action={resend.bind(null, order.id)}
          className="flex items-center flex-wrap gap-3"
        >
          <p role="status">
            {sk ? "Neodoslané e-maily" : "Unsent emails"} · {pending.length}
          </p>
          <Button type="submit" variant="soft">
            {sk ? "Skúsiť znova" : "Retry delivery"}
          </Button>
        </form>
      )}
    </section>
  );
}

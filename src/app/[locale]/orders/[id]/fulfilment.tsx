import { FieldLabel } from "@/components/field-label";
import { PaperAirplaneIcon } from "@heroicons/react/24/outline";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { Button, TextArea } from "@radix-ui/themes";
import { auth } from "@/auth";
import getDb from "@/db";
import { pendingMail } from "@/shop/outbox";
import PendingMail from "./pending-mail";
import { findOrder, type AcceptedOrder } from "@/shop/orders";
import { flush } from "@/shop/mail";
import { copy } from "@/shop/copy";
import { conversation } from "@/shop/conversation";
import { OrderConversation } from "@/components/order-conversation";
import type { Locales } from "@/i18n/locales";

const sequence = [
  "new",
  "processed",
  "prepared",
  "delivery",
  "delivered",
] as const;

function review(id: string, latest: string) {
  return getDb()
    .$client.prepare(
      `UPDATE orderReply SET reviewed=? WHERE orderId=? AND body IS NOT NULL AND reviewed IS NULL
      AND rowid<=(SELECT rowid FROM orderReply WHERE orderId=? AND id=?)`,
    )
    .bind(new Date().toISOString(), id, id, latest);
}

async function markRead(id: string, latest: string) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  await review(id, latest).run();
  revalidatePath("/[locale]/orders", "layout");
}

async function update(
  id: string,
  revision: number,
  latest: string | null,
  form: FormData,
) {
  "use server";
  if ((await auth())?.user.role !== "admin") return;
  const order = await findOrder(id);
  const note = String(form.get("note") ?? "").trim();
  const status = sequence.find((s) => s === form.get("status"));
  if (
    !order ||
    !status ||
    order.revision !== revision ||
    order.cancelledAt ||
    note.length > 2000
  )
    return;
  if (
    sequence.indexOf(status) < sequence.indexOf(order.status) ||
    (!note && status === order.status)
  )
    return;
  const db = getDb().$client;
  const replying = order.status === "delivered";
  const now = new Date().toISOString();
  const [changed] = await db.batch([
    db
      .prepare(
        `UPDATE "order" SET photoExpires=CASE WHEN status!='delivered' AND ?='delivered' THEN ? ELSE photoExpires END,status=?,revision=revision+1,updated=? WHERE id=? AND revision=? AND cancelledAt IS NULL`,
      )
      .bind(status, Date.now() + 60 * 86400000, status, now, id, revision),
    db
      .prepare(
        `INSERT INTO outbox (id,orderId,staff,status,revision,note,created)
      SELECT ?,id,0,status,revision,?,? FROM "order" WHERE id=? AND changes()=1`,
      )
      .bind(
        (replying ? "note-" : "") + crypto.randomUUID(),
        note || null,
        now,
        id,
      ),
  ]);
  if (changed.meta.changes) {
    if (latest && note) await review(id, latest).run();
    await flush(id);
  }
  revalidatePath("/[locale]/orders", "layout");
}

export default async function Fulfilment({ order }: { order: AcceptedOrder }) {
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const { status } = copy[locale];
  const [pending, entries] = await Promise.all([
    pendingMail(getDb().$client, order.id),
    conversation(order.id),
  ]);
  const latest = entries.findLast((entry) => entry.pending)?.id;
  const complete = order.status === "delivered";
  if (!pending.length && !entries.length && order.cancelledAt) return null;
  return (
    <section
      id="conversation"
      className="scroll-mt-24 space-y-4 border-t border-gray-6 pt-5"
    >
      <OrderConversation entries={entries} locale={locale} staff />
      {latest && (
        <form action={markRead.bind(null, order.id, latest)}>
          <Button type="submit" variant="soft">
            {sk ? "Označiť ako vybavené" : "Mark resolved"}
          </Button>
        </form>
      )}
      {!order.cancelledAt && (
        <form
          className="grid gap-3"
          action={update.bind(null, order.id, order.revision, latest ?? null)}
        >
          {complete ? (
            <input type="hidden" name="status" value="delivered" />
          ) : (
            <label className="grid gap-2 text-lg font-semibold">
              <FieldLabel required>
                {sk ? "Stav objednávky" : "Order status"}
              </FieldLabel>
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
          )}
          <label className="grid gap-2 text-sm font-medium">
            <FieldLabel required={complete}>
              {complete
                ? sk
                  ? "Odpoveď zákazníkovi"
                  : "Reply to customer"
                : sk
                  ? "Správa pre zákazníka"
                  : "Message to customer"}
            </FieldLabel>
            <TextArea
              size="3"
              rows={3}
              name="note"
              maxLength={2000}
              required={complete}
            />
          </label>
          <p className="break-words text-sm text-gray-11">
            {complete
              ? sk
                ? "Odpoveď pošleme na"
                : "Reply will be emailed to"
              : sk
                ? "Zmenu stavu aj správu pošleme na"
                : "Status changes and messages will be emailed to"}{" "}
            {order.email}.
          </p>
          <Button size="3" type="submit">
            <PaperAirplaneIcon className="size-4" />
            {complete
              ? sk
                ? "Odoslať odpoveď"
                : "Send reply"
              : sk
                ? "Uložiť a poslať e-mail"
                : "Save and email customer"}
          </Button>
        </form>
      )}
      {pending.length > 0 && (
        <PendingMail id={order.id} pending={pending} sk={sk} />
      )}
    </section>
  );
}

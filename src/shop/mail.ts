import { render } from "@react-email/render";
import { OrderEmail } from "../../emails/_order";
import { eq } from "drizzle-orm";
import getDb from "@/db";
import { createOrderLink } from "@/db/order-access";
import { outbox } from "@/db/schema";
import { sizeLabel, toSize } from "@/components/shop/print";
import { guaranteeFile, termsFile } from "@/lib/policies";
import { support, supportLinks } from "@/lib/support";
import { getResend } from "@/emails";
import { copy, money } from "./copy";
import { findOrder, type AcceptedOrder } from "./orders";

type Message = typeof outbox.$inferSelect;

/** One per order, so cancelling can never send two emails. */
export const cancellationId = (orderId: string) => "cancelled-" + orderId;

async function compose(order: AcceptedOrder, message: Message) {
  const origin = process.env.PIXEA_MAIL_ORIGIN;
  const to = message.staff ? process.env.PIXEA_STAFF_EMAIL : order.email;
  if (!origin || !to || !/^https:\/\/[a-z0-9.-]+$/i.test(origin))
    throw Error("Missing mail settings");
  const { snapshot, reference } = order;
  const locale = message.staff ? "sk" : snapshot.locale;
  const t = copy[locale];
  const status = message.status;
  const href =
    origin +
    (message.staff
      ? "/sk/objednavky/" + order.id
      : await createOrderLink(order.id, locale));
  const correction = message.id.startsWith("correction-");
  const cancelled = message.id === cancellationId(order.id);
  const title = cancelled
    ? t.cancelled
    : correction
      ? message.staff
        ? "Zákazník odoslal úpravy objednávky"
        : locale === "sk"
          ? "Skontrolujte objednávku"
          : "Please check your order"
      : message.staff
        ? "Nová objednávka"
        : message.revision === 0
          ? t.order
          : t.status[status];
  const subject = "Pixea · " + title + " " + reference;

  const payment = snapshot.checkout.payment;
  const amount =
    correction || cancelled
      ? undefined
      : (order.paid
          ? t.received
          : payment === "collection"
            ? t.due
            : t.transfer) +
        " · " +
        money(order.total, locale);
  // The first email confirms the contract, so it says what was ordered.
  const first =
    !message.staff && !correction && !cancelled && message.revision === 0;
  const ordered = first
    ? [
        ...snapshot.lines.map(
          (line) =>
            `${line.name[locale]} · ${sizeLabel(toSize(line.item.size.dimensions), locale)} cm · ${line.quantity} ${line.perPhoto ? t.pieces : t.sets} · ${money(line.cents, locale)}`,
        ),
        `${t[snapshot.checkout.delivery]} · ${money(snapshot.deliveryFee, locale)}`,
        snapshot.destination,
        ...(snapshot.paymentFee
          ? [`${t.collection} · ${money(snapshot.paymentFee, locale)}`]
          : []),
      ].join("\n")
    : "";
  const details = cancelled
    ? [message.note ?? "", t.cancelledText].filter(Boolean)
    : correction
      ? [
          message.staff
            ? "Porovnajte navrhnuté úpravy s pôvodnou objednávkou."
            : locale === "sk"
              ? "Otvorte objednávku a skontrolujte označené položky."
              : "Open your order to review the marked items.",
        ]
      : [
          message.revision === 0 ? t.status[status] : "",
          message.note,
          !message.staff &&
            (message.revision === 0 ? t.next : t.progress[status]),
          ordered,
          first && snapshot.terms && t.attached,
        ].filter((line): line is string => !!line);
  if (
    !message.staff &&
    !correction &&
    (message.revision === 0 || status === "delivered" || cancelled)
  ) {
    details.push(
      order.photoExpires
        ? (locale === "sk" ? "Fotografie do " : "Photos available until ") +
            new Date(order.photoExpires).toLocaleString(locale, {
              timeZone: "Europe/Bratislava",
            })
        : locale === "sk"
          ? "Fotografie uchovávame 60 dní od doručenia alebo prevzatia."
          : "Photos are kept for 60 days after delivery or collection.",
    );
  }
  const html = await render(
    OrderEmail({ locale, title, reference, href, details, payment: amount }),
  );
  return {
    from: "Pixea <no-reply@pixea.sk>",
    replyTo: support.email ?? undefined,
    to,
    subject,
    html,
    ...(first &&
      snapshot.terms && {
        attachments: [termsFile(locale), await guaranteeFile(locale)],
      }),
    text: [
      subject,
      ...details,
      ...(amount ? [amount] : []),
      t.view + " " + href,
      [t.help, ...supportLinks(locale).map((link) => link.label)].join(" "),
    ].join("\n\n"),
  };
}

async function deliver(order: AcceptedOrder, staff: boolean) {
  const db = getDb();
  const sql = db.$client;
  // After a cancellation, older unsent messages would only confuse.
  const only = order.cancelledAt ? cancellationId(order.id) : null;
  while (true) {
    const lease = crypto.randomUUID();
    const now = new Date();
    const claim = await sql
      .prepare(
        `UPDATE outbox SET lease=?,tried=? WHERE id=(
      SELECT id FROM outbox WHERE orderId=? AND staff=? AND sent IS NULL AND (? IS NULL OR id=?) ORDER BY revision LIMIT 1
    ) AND (lease IS NULL OR tried<?) RETURNING id`,
      )
      .bind(
        lease,
        now.toISOString(),
        order.id,
        Number(staff),
        only,
        only,
        new Date(now.getTime() - 120000).toISOString(),
      )
      .first<string>("id");
    if (!claim) return;
    try {
      const row = await db.query.outbox.findFirst({
        where: eq(outbox.id, claim),
      });
      if (!row || row.lease !== lease) return;
      const payload = row.payload ?? JSON.stringify(await compose(order, row));
      if (!row.payload) {
        const saved = await sql
          .prepare("UPDATE outbox SET payload=? WHERE id=? AND lease=?")
          .bind(payload, claim, lease)
          .run();
        if (!saved.meta.changes) return;
      }
      const result = await getResend().emails.send(JSON.parse(payload), {
        idempotencyKey: claim,
      });
      if (result.error) throw Error("Pending delivery");
      await sql
        .prepare(
          "UPDATE outbox SET sent=?,lease=NULL,payload=NULL WHERE id=? AND lease=?",
        )
        .bind(new Date().toISOString(), claim, lease)
        .run();
    } catch {
      await sql
        .prepare("UPDATE outbox SET lease=NULL WHERE id=? AND lease=?")
        .bind(claim, lease)
        .run();
      return;
    }
  }
}

export async function flush(id: string) {
  if (process.env.PIXEA_ENVIRONMENT === "preview") return;
  const order = await findOrder(id);
  if (order) await Promise.all([deliver(order, false), deliver(order, true)]);
}

import { eq } from "drizzle-orm";
import getDb from "@/db";
import { createOrderLink } from "@/db/order-access";
import { outbox } from "@/db/schema";
import { getResend } from "@/emails";
import { copy, money } from "./copy";
import { findOrder, type AcceptedOrder } from "./orders";

type Message = typeof outbox.$inferSelect;
const escape = (s: string) =>
  s
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");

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
  const title = correction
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
  const details = correction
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
        (order.paid
          ? t.received
          : payment === "collection"
            ? t.due
            : t.transfer) +
          " · " +
          money(order.total, locale),
      ].filter((line): line is string => !!line);
  const html = `<article style="max-width:520px;margin:20px auto;color:#182032;font:16px/1.5 Arial,sans-serif">
    <strong style="color:#1754b4">Pixea</strong>
    <h1 style="font-size:23px">${escape(title)} · ${reference}</h1>
    ${details.map((line) => "<p>" + escape(line) + "</p>").join("")}
    <p><a style="display:inline-block;padding:12px 20px;background:#1754b4;color:white;border-radius:8px;text-decoration:none" href="${escape(href)}">${t.view}</a></p>
    <p>${t.help} <a href="mailto:info@pixea.sk">info@pixea.sk</a></p></article>`;
  return {
    from: "Pixea <no-reply@pixea.sk>",
    replyTo: "info@pixea.sk",
    to,
    subject,
    html,
    text: [
      subject,
      ...details,
      t.view + " " + href,
      t.help + " info@pixea.sk",
    ].join("\n\n"),
  };
}

async function deliver(order: AcceptedOrder, staff: boolean) {
  const db = getDb();
  const sql = db.$client;
  while (true) {
    const lease = crypto.randomUUID();
    const now = new Date();
    const claim = await sql
      .prepare(
        `UPDATE outbox SET lease=?,tried=? WHERE id=(
      SELECT id FROM outbox WHERE orderId=? AND staff=? AND sent IS NULL ORDER BY revision LIMIT 1
    ) AND (lease IS NULL OR tried<?) RETURNING id`,
      )
      .bind(
        lease,
        now.toISOString(),
        order.id,
        Number(staff),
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

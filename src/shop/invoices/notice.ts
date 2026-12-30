import { deliver, type Message } from "../outbox.ts";
import {
  imprint,
  attached,
  button,
  contactLine,
  letter,
} from "../../emails/template.ts";
import {
  contactLinks,
  loadShop,
  type ShopDetails,
} from "../../lib/shop-details.ts";

type Recipient = { id: string; email: string; reference: string };

export function invoiceNotice(
  origin: string,
  order: Recipient,
  message: Message,
  shop: ShopDetails,
) {
  const { locale, subject } = message;
  if (
    !locale ||
    !subject ||
    !/^[^<>&"']+ PX-[FZD]-\d{4}-\d{6}$/.test(subject) ||
    !/^https:\/\/[a-z0-9.-]+$/i.test(origin) ||
    !/^\d{10}$/.test(order.reference)
  )
    throw Error("Invalid invoice notice");
  const sk = locale === "sk";
  const label = sk ? "Zobraziť doklady" : "View documents";
  const summary = (sk ? "Objednávka " : "Order ") + order.reference;
  const path =
    (sk ? "/sk/potvrdenie/" : "/en/receipt/") +
    encodeURIComponent(order.id) +
    "#documents";
  const href = origin + path;
  const help = contactLinks(shop, locale);
  const html = letter({
    locale,
    shop,
    title: subject,
    preview: summary,
    aside: summary,
    content: button(label, href),
    links: help,
  });
  return {
    from: "Pixea <no-reply@pixea.sk>",
    to: order.email,
    replyTo: help[0].label,
    subject,
    text: [
      subject,
      summary,
      label + " " + href,
      contactLine(help),
      imprint(locale, shop).join("\n"),
    ].join("\n\n"),
    html,
    attachments: attached,
  };
}

export async function notifyInvoices(
  db: D1Database,
  origin: string,
  send: Parameters<typeof deliver<ReturnType<typeof invoiceNotice>>>[4],
) {
  const { results } = await db
    .prepare(
      `SELECT o.id, o.email, o.reference, q.id notice FROM outbox q
    JOIN "order" o ON o.id=q.orderId
    JOIN invoice i ON i.id=substr(q.id,9,36) AND i.orderId=q.orderId
    WHERE q.id LIKE 'invoice-%' AND q.sent IS NULL AND q.staff=0
      AND o.email=json_extract(o.snapshot,'$.checkout.email') AND o.email=json_extract(i.snapshot,'$.email')
      AND NOT EXISTS(SELECT 1 FROM outbox other WHERE other.orderId=o.id AND other.sent IS NULL
        AND other.staff=0 AND (o.cancelledAt IS NULL OR other.id='cancelled-'||o.id OR other.id LIKE 'invoice-%')
        AND (other.revision,other.rowid)<(q.revision,q.rowid))
    ORDER BY q.tried,q.rowid LIMIT 8`,
    )
    .all<Recipient & { notice: string }>();
  if (!results.length) return;
  const shop = await loadShop(db);
  for (const order of results)
    await deliver(
      db,
      order.id,
      false,
      async (message) => invoiceNotice(origin, order, message, shop),
      send,
      order.notice,
    );
}

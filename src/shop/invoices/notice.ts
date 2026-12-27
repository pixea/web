import { deliver, type Message } from "../outbox.ts";
import { contacts, link, button, render } from "../../../retention/layout.mjs";

type Recipient = { id: string; email: string; reference: string };

export function invoiceNotice(
  origin: string,
  order: Recipient,
  message: Message,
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
  const help = contacts(locale);
  const html = render(
    locale,
    subject,
    `
  <p>${summary}</p>
  <a class="primary" ${button} href="${href}">${label}</a>
  <footer style="margin-top:32px;padding-top:16px;border-top:1px solid #dfe1e8">
    ${help.map(([name, url]) => `<a ${link} href="${url}">${name}</a>`).join(" &nbsp; ")}
  </footer>`,
  );
  return {
    from: "Pixea <no-reply@pixea.sk>",
    to: order.email,
    replyTo: help[0][0],
    subject,
    text: [
      subject,
      summary,
      label + " " + href,
      help.map(([name]) => name).join(" · "),
    ].join("\n\n"),
    html,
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
  for (const order of results)
    await deliver(
      db,
      order.id,
      false,
      async (message) => invoiceNotice(origin, order, message),
      send,
      order.notice,
    );
}

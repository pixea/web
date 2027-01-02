import { readPreferences } from "./settings/preferences";
import { trackingNumber } from "./dispatch-queue";
import { subscribed } from "./consent";
import { stopLink } from "../../retention/reminder.mjs";
import { documentById, credited } from "./invoices/ledger";
import { invoiceNotice } from "./invoices/notice";
import getDb from "@/db";
import { createOrderLink } from "@/db/order-access";
import { sizeLabel, toSize } from "@/components/shop/print";
import { guaranteeFile, termsFile } from "@/lib/policies";
import { contactLinks, loadShop } from "@/lib/shop-details";
import { getResend } from "@/emails";
import {
  steps,
  advert,
  imprint,
  attached,
  button,
  contactLine,
  letter as compile,
  link,
  muted,
  quote,
  rows,
  text,
  type Row,
} from "@/emails/template";
import { copy, money } from "./copy";
import type { Line } from "./model";
import { findOrder, type AcceptedOrder } from "./orders";
import { cancellationId, deliver, queue, type Message } from "./outbox";
import { canReply, replyMetadata } from "./support-mail";
import { replyAddress } from "./reply-address";
import { alertRecipients } from "./staff-alerts";

export { cancellationId };

const letters = {
  en: {
    confirmed: "Thanks for your order!",
    note: "A message about your order",
    reply: "You can reply to this email.",
    transfer:
      "Open your order for the QR code and bank details. If you’ve already paid, please don’t pay again.",
    correction: "Please check your order",
    review: "Open your order to review the marked items.",
    delivery: "Your prints are on their way!",
    tracking: "Parcel number",
    delivered: "Your order has been delivered",
    prints: (n: number) => (n === 1 ? "1 print" : n + " prints"),
    sets: (n: number) => (n === 1 ? "1 set" : n + " sets"),
    more: (n: number) => "+ " + n + " more",
    feedback: "Leave feedback",
    stop: "Stop offers",
    steps: ["Review", "Printing", "On the way", "Delivered"],
    privacy: "Your feedback is private and helps us improve our service.",
    offer: (percent: number) =>
      `If you let us quote it anonymously, you’ll get ${percent}% off your next prints, whatever you say.`,
  },
  sk: {
    confirmed: "Ďakujeme za objednávku!",
    note: "Správa k vašej objednávke",
    reply: "Odpovedať môžete priamo na tento e-mail.",
    transfer:
      "QR kód a údaje na platbu nájdete v objednávke. Ak ste už zaplatili, platbu neopakujte.",
    correction: "Skontrolujte objednávku",
    review: "Otvorte objednávku a skontrolujte označené položky.",
    delivery: "Vaše fotografie sú na ceste!",
    tracking: "Číslo zásielky",
    delivered: "Vaša objednávka je doručená",
    prints: (n: number) => n + " ks",
    sets: (n: number) =>
      n + (n === 1 ? " súprava" : n < 5 ? " súpravy" : " súprav"),
    more: (n: number) =>
      "+ " + n + (n === 1 ? " položka" : n < 5 ? " položky" : " položiek"),
    feedback: "Ohodnotiť objednávku",
    stop: "Vypnúť ponuky",
    steps: ["Kontrola", "Výroba", "Na ceste", "Doručená"],
    privacy: "Vaše hodnotenie je súkromné a pomáha nám zlepšiť naše služby.",
    offer: (percent: number) =>
      `Ak nám dovolíte anonymne ho citovať, získate ${percent} % zľavu na ďalšiu tlač fotiek bez ohľadu na obsah hodnotenia.`,
  },
};

const stage = { new: 0, processed: 1, prepared: 1, delivery: 2, delivered: 3 };

async function compose(order: AcceptedOrder, message: Message, staff: boolean) {
  const origin = process.env.PIXEA_MAIL_ORIGIN;
  const to = staff ? process.env.PIXEA_STAFF_EMAIL : order.email;
  if (!origin || !to || !/^https:\/\/[a-z0-9.-]+$/i.test(origin))
    throw Error("Missing mail settings");
  const shop = await loadShop(getDb().$client);
  if (!staff && message.id.startsWith("invoice-")) {
    const invoice = await documentById(
      getDb().$client,
      order.id,
      message.id.slice(8, 44),
    );
    if (
      invoice?.snapshot.email !== order.email ||
      order.email !== order.snapshot.checkout.email
    )
      throw Error("Check buyer");
    return invoiceNotice(origin, order, message, shop);
  }
  const { snapshot, reference } = order;
  const locale = staff ? "sk" : (message.locale ?? snapshot.locale);
  const t = copy[locale];
  const letter = letters[locale];
  const { status, note } = message;
  const alert = staff && message.id.startsWith("reply-");
  const standalone = message.id.startsWith("note-");
  const correction = message.id.startsWith("correction-");
  const cancelled = message.id === cancellationId(order.id);
  const first =
    !staff &&
    !correction &&
    !cancelled &&
    !standalone &&
    message.revision === 0;
  const replyTo =
    !staff && !cancelled ? await replyAddress(order.id) : undefined;
  const address = replyTo ?? shop.email;
  const payment = snapshot.checkout.payment;
  const adjusted = !order.paid && (await credited(getDb().$client, order.id));
  let title: string = t.status[status];
  let intro: string = t.progress[status];
  let action: string = t.view;
  let replyByEmail = false;
  let amount: Row | undefined;
  const shipment: Row[] = [];
  const details: Row[] = [];
  let terms = "";
  let hint = "";
  let stop: string | undefined;

  function describe(line: Line): Row {
    const size = sizeLabel(toSize(line.item.size.dimensions), locale);
    const count = line.perPhoto ? letter.prints : letter.sets;
    return {
      name: line.name[locale],
      detail: `${size} cm · ${count(line.quantity)}`,
    };
  }

  if (alert) {
    title = "Správa od zákazníka";
    intro = "Zákazník vám napísal k objednávke.";
    action = "Otvoriť správy";
  } else if (cancelled) {
    title = t.cancelled;
    intro = t.cancelledText;
  } else if (correction) {
    title = staff ? "Zákazník odoslal úpravy objednávky" : letter.correction;
    intro = staff
      ? "Porovnajte navrhnuté úpravy s pôvodnou objednávkou."
      : letter.review;
  } else {
    if (staff) {
      title = "Nová objednávka";
      intro = "Otvorte objednávku a skontrolujte fotografie.";
    } else if (first) {
      title = letter.confirmed;
      intro = t.next;
      if (!adjusted && !order.paid && payment === "transfer")
        hint = letter.transfer;
      details.push(
        ...snapshot.lines.map((line) => ({
          ...describe(line),
          value: money(line.cents, locale),
        })),
        {
          name: t[snapshot.checkout.delivery],
          detail: snapshot.destination,
          value: money(snapshot.deliveryFee, locale),
        },
      );
      if (snapshot.paymentFee)
        details.push({
          name: t.collection,
          value: money(snapshot.paymentFee, locale),
        });
      if (snapshot.terms) terms = t.attached;
    } else if (status === "delivered" && !standalone) {
      intro += " " + letter.privacy;
      // The discount belongs to an account, and it is advertising: only
      // people who have offers switched on get it, with a way to stop them.
      const account = await getDb()
        .$client.prepare(
          `SELECT id FROM user WHERE email=? AND emailVerified IS NOT NULL AND ${subscribed}`,
        )
        .bind(to)
        .first<{ id: string }>();
      const { percent } = (await readPreferences(getDb().$client)).reward;
      if (percent && account && process.env.AUTH_SECRET) {
        hint = letter.offer(percent);
        stop = await stopLink(
          origin,
          locale,
          process.env.AUTH_SECRET,
          account.id,
          to,
        );
      }
      title = letter.delivered;
      action = letter.feedback;
    } else if (note) {
      title = message.locale && message.subject ? message.subject : letter.note;
      replyByEmail = !!address;
      intro = replyByEmail ? letter.reply : "";
    } else if (status === "delivery") {
      title = letter.delivery;
      intro = "";
      shipment.push(...snapshot.lines.slice(0, 3).map(describe));
      const remaining = snapshot.lines.length - shipment.length;
      if (remaining) shipment.push({ name: letter.more(remaining) });
      const number = await trackingNumber(getDb().$client, order.id);
      if (number) shipment.push({ name: letter.tracking, value: number });
    }
    if (
      first ||
      staff ||
      (!standalone && status === "delivery" && payment === "collection")
    ) {
      const label = order.paid
        ? t.received
        : payment === "collection"
          ? t.due
          : t.transfer;
      if (!adjusted)
        amount = {
          name: label,
          value: money(order.settledCents ?? order.total, locale),
          strong: true,
        };
    }
  }

  if (
    !staff &&
    !cancelled &&
    !correction &&
    !standalone &&
    title !== letter.note &&
    status !== "delivered"
  ) {
    const { mails } = await readPreferences(getDb().$client);
    intro = mails[status][locale] || intro;
  }

  const personal = standalone || title === letter.note;
  const summary = [
    t.order + " " + reference,
    !cancelled &&
      (first || staff || correction || personal) &&
      t.status[status],
  ]
    .filter(Boolean)
    .join(" · ");
  const subject =
    message.locale && message.subject
      ? message.subject
      : "Pixea · " + title + " · " + reference;
  const href =
    origin +
    (staff
      ? "/sk/objednavky/" + order.id + (alert ? "#conversation" : "")
      : await createOrderLink(order.id, locale, undefined, personal));
  const help = staff ? [] : contactLinks(shop, locale, reference);
  const underway = !staff && !cancelled && !correction && !personal;
  const listed = [...shipment, ...details, ...(amount ? [amount] : [])];
  const html = compile({
    locale,
    shop,
    title,
    preview: intro || summary,
    aside: t.order + " " + reference,
    content: [
      underway
        ? steps(letter.steps, stage[status])
        : summary.includes(" · ") && muted(t.status[status]),
      note && quote(note),
      intro && text(intro),
      rows(listed),
      hint && muted(hint),
      replyByEmail ? link(action, href) : button(action, href),
      terms && muted(terms),
    ]
      .filter(Boolean)
      .join("\n"),
    footer: stop ? advert[locale] : staff ? undefined : t.help,
    links: stop ? [{ label: letter.stop, href: stop }, ...help] : help,
  });
  const bcc = staff ? await alertRecipients(getDb().$client, to) : [];
  return {
    from: "Pixea <no-reply@pixea.sk>",
    replyTo: address,
    to,
    ...(bcc.length && { bcc }),
    subject,
    html,
    attachments: [
      ...attached,
      ...(first && snapshot.terms
        ? [
            await termsFile(locale, snapshot.terms.version),
            await guaranteeFile(locale),
          ]
        : []),
    ],
    text: [
      title,
      summary,
      note,
      intro,
      hint,
      listed
        .map(({ name, detail, value }) =>
          [name, detail, value].filter(Boolean).join(" · "),
        )
        .join("\n"),
      action + " " + href,
      terms,
      stop && [advert[locale], letter.stop + " " + stop].join("\n"),
      !staff && [t.help, contactLine(help)].join(" "),
      imprint(locale, shop).join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

async function direct(message: Message) {
  const { locale, subject, note } = message;
  const db = getDb().$client;
  const row = await db
    .prepare("SELECT recipient,replyId FROM directMail WHERE id=?")
    .bind(message.id)
    .first<{ recipient: string; replyId: string | null }>();
  if (!row || !locale || !subject || !note) throw Error("Missing message");
  const to = row.recipient;
  const reply =
    row.replyId && canReply() ? await replyMetadata(db, row.replyId) : null;
  if (
    row.replyId &&
    (!reply || reply.contact !== to || reply.subject !== subject)
  )
    throw Error("Missing reply address");
  const shop = await loadShop(db);
  const intro = letters[locale].reply;
  return {
    from: "Pixea <no-reply@pixea.sk>",
    replyTo: reply?.replyTo ?? shop.email,
    headers: reply?.headers,
    to,
    subject,
    html: compile({
      locale,
      shop,
      title: subject,
      content: quote(note) + text(intro),
      links: contactLinks(shop, locale),
    }),
    attachments: attached,
    text: [
      subject,
      note,
      intro,
      contactLine(contactLinks(shop, locale)),
      imprint(locale, shop).join("\n"),
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

/** Test sites queue emails like the real shop but never send them. */
export function sendsMail() {
  return (
    process.env.PIXEA_ENVIRONMENT !== "preview" && !!process.env.AUTH_RESEND_KEY
  );
}

export async function flush(
  id: string,
  first?: { id: string; staff: number },
  force = false,
) {
  if (!sendsMail()) return;
  const db = getDb().$client;
  const independent = queue(id).table === "directMail";
  await Promise.all(
    (first ? [!!first.staff] : independent ? [false] : [false, true]).map(
      (staff) =>
        deliver(
          db,
          id,
          staff,
          async (row) => {
            if (independent) return direct(row);
            const order = await findOrder(id);
            if (!order) throw Error("Order unavailable");
            return compose(order, row, staff);
          },
          (payload, idempotencyKey) =>
            getResend().emails.send(payload, {
              idempotencyKey,
              signal: AbortSignal.timeout(60_000),
            }),
          first?.id,
          !!first,
          force,
        ),
    ),
  );
}

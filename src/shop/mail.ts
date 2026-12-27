import { documentById, credited } from "./invoices/ledger";
import { invoiceNotice } from "./invoices/notice";
import { render } from "@react-email/render";
import { OrderEmail } from "../../emails/_order";
import getDb from "@/db";
import { createOrderLink } from "@/db/order-access";
import { sizeLabel, toSize } from "@/components/shop/print";
import { guaranteeFile, termsFile } from "@/lib/policies";
import { support, supportLinks } from "@/lib/support";
import { getResend } from "@/emails";
import { copy, money } from "./copy";
import type { Line } from "./model";
import { findOrder, type AcceptedOrder } from "./orders";
import { cancellationId, deliver, queue, type Message } from "./outbox";
import { canReply, replyMetadata } from "./support-mail";
import { replyAddress } from "./reply-address";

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
    prints: (n: number) => (n === 1 ? "1 print" : n + " prints"),
    sets: (n: number) => (n === 1 ? "1 set" : n + " sets"),
    more: (n: number) => "+ " + n + " more",
    feedback: "Leave feedback",
    privacy:
      "Your feedback is private and helps us improve our service. If you let us quote it anonymously, you’ll get 5% off your next prints, whatever you say.",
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
    prints: (n: number) => n + " ks",
    sets: (n: number) =>
      n + (n === 1 ? " súprava" : n < 5 ? " súpravy" : " súprav"),
    more: (n: number) =>
      "+ " + n + (n === 1 ? " položka" : n < 5 ? " položky" : " položiek"),
    feedback: "Ohodnotiť objednávku",
    privacy:
      "Vaše hodnotenie je súkromné a pomáha nám zlepšiť naše služby. Ak nám dovolíte anonymne ho citovať, získate 5 % zľavu na ďalšiu tlač fotiek bez ohľadu na obsah hodnotenia.",
  },
};

async function compose(order: AcceptedOrder, message: Message, staff: boolean) {
  const origin = process.env.PIXEA_MAIL_ORIGIN;
  const to = staff ? process.env.PIXEA_STAFF_EMAIL : order.email;
  if (!origin || !to || !/^https:\/\/[a-z0-9.-]+$/i.test(origin))
    throw Error("Missing mail settings");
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
    return invoiceNotice(origin, order, message);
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
  const address = replyTo ?? support.email ?? undefined;
  const payment = snapshot.checkout.payment;
  const adjusted = !order.paid && (await credited(getDb().$client, order.id));
  let title: string = t.status[status];
  let intro: string = t.progress[status];
  let action: string = t.view;
  let replyByEmail = false;
  let amount: string | undefined;
  const shipment: string[] = [];
  const details: string[] = [];

  function describe(line: Line) {
    const size = sizeLabel(toSize(line.item.size.dimensions), locale);
    const count = line.perPhoto ? letter.prints : letter.sets;
    return `${line.name[locale]} · ${size} cm · ${count(line.quantity)}`;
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
        intro += " " + letter.transfer;
      details.push(
        ...snapshot.lines.map(
          (line) => `${describe(line)} · ${money(line.cents, locale)}`,
        ),
        `${t[snapshot.checkout.delivery]} · ${money(snapshot.deliveryFee, locale)}`,
        snapshot.destination,
      );
      if (snapshot.paymentFee)
        details.push(`${t.collection} · ${money(snapshot.paymentFee, locale)}`);
      if (snapshot.terms) details.push(t.attached);
    } else if (status === "delivered" && !standalone) {
      intro += " " + letter.privacy;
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
      if (remaining) shipment.push(letter.more(remaining));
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
        amount =
          label + " · " + money(order.settledCents ?? order.total, locale);
    }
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
  const html = await render(
    OrderEmail({
      locale,
      title,
      reference,
      summary,
      note,
      intro,
      shipment,
      href,
      action,
      replyByEmail,
      details,
      amount,
    }),
  );
  return {
    from: "Pixea <no-reply@pixea.sk>",
    replyTo: address,
    to,
    subject,
    html,
    ...(first &&
      snapshot.terms && {
        attachments: [termsFile(locale), await guaranteeFile(locale)],
      }),
    text: [
      title,
      summary,
      note,
      intro,
      shipment.join("\n"),
      amount,
      action + " " + href,
      ...details,
      [t.help, ...supportLinks(locale).map((link) => link.label)].join(" "),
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
  const intro = support.email ? letters[locale].reply : "";
  return {
    from: "Pixea <no-reply@pixea.sk>",
    replyTo: reply?.replyTo ?? support.email ?? undefined,
    headers: reply?.headers,
    to,
    subject,
    html: await render(
      OrderEmail({
        locale,
        title: subject,
        summary: "",
        note,
        intro,
        shipment: [],
        action: "",
        replyByEmail: true,
        details: [],
      }),
    ),
    text: [
      subject,
      note,
      intro,
      supportLinks(locale)
        .map((link) => link.label)
        .join(" "),
    ]
      .filter(Boolean)
      .join("\n\n"),
  };
}

export async function flush(id: string) {
  if (
    process.env.PIXEA_ENVIRONMENT === "preview" ||
    !process.env.AUTH_RESEND_KEY
  )
    return;
  const db = getDb().$client;
  const independent = queue(id).table === "directMail";
  await Promise.all(
    (independent ? [false] : [false, true]).map((staff) =>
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
      ),
    ),
  );
}

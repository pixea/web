import QRCode from "qrcode";
import Image from "next/image";
import type { Order } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { labels } from "./labels";
import { money } from "./pricing";
import { LineSummary } from "./summary";
import { payCode } from "./payment";

export async function Receipt({
  order,
  locale,
  staff = false,
}: {
  order: Order;
  locale: Locales;
  staff?: boolean;
}) {
  const t = labels[locale];
  const { checkout, bank, fees, lines, notes } = order.snapshot;
  const address = checkout.address;
  const discount = lines.reduce((n, l) => n + l.discount, 0);
  const total = money(order.total, locale);
  const qr =
    bank && !order.paid && !staff
      ? await QRCode.toString(payCode(bank, order.total, order.reference!), {
          type: "svg",
          margin: 4,
        })
      : null;
  return (
    <>
      <div className="shop-row">
        <h1>
          {t.complete} #{order.reference}
        </h1>
        <b>{t.status[order.status]}</b>
      </div>
      <div className="grid gap-5 md:grid-cols-2 items-start">
        <div className="shop-panel">
          <small>{order.created} UTC</small>
          {lines.map((line) => (
            <LineSummary
              key={line.id}
              line={line}
              locale={locale}
              source={"order=" + order.id + (staff ? "&staff" : "")}
            />
          ))}
          {discount > 0 && (
            <div className="shop-row">
              {t.discount}
              <b>−{money(discount, locale)}</b>
            </div>
          )}
          <div className="shop-row">
            {t[checkout.delivery]}
            <b>{money(fees.shipping, locale)}</b>
          </div>
          {checkout.payment === "cod" && (
            <div className="shop-row">
              {t.cod}
              <b>{money(fees.cod, locale)}</b>
            </div>
          )}
          <div className="shop-row">
            <h2>{t.amount}</h2>
            <h2>{total}</h2>
          </div>
          {staff && (
            <a href={"/api/download/" + order.id}>Download all · ZIP</a>
          )}
        </div>
        <div className="shop-panel">
          <h2>{checkout.name}</h2>
          <p>
            {checkout.email} · {checkout.phone}
          </p>
          <p>
            {t[checkout.delivery]} ·{" "}
            {address
              ? [
                  address.street,
                  address.additional,
                  address.city,
                  address.zip,
                  address.country,
                ]
                  .filter(Boolean)
                  .join(", ")
              : checkout.destination}
          </p>
          <strong>
            {t[checkout.payment]} ·{" "}
            {order.paid ? t.paid : bank ? t.await : total}
          </strong>
          {qr && bank && (
            <>
              <Image
                unoptimized
                width={240}
                height={240}
                alt="PAY by square"
                src={
                  "data:image/svg+xml;charset=utf-8," + encodeURIComponent(qr)
                }
              />
              <p>{t.pending}</p>
              <p className="select-all">
                {t.beneficiary} · {bank.name}
              </p>
              <p className="select-all">IBAN · {bank.iban}</p>
              <b className="select-all">
                {t.reference} · {order.reference}
              </b>
              <strong>{total}</strong>
            </>
          )}
          {notes.map((n) => (
            <blockquote key={n.date}>
              <small>{n.date}</small>
              <p className="whitespace-pre-line">{n.text}</p>
            </blockquote>
          ))}
        </div>
      </div>
    </>
  );
}

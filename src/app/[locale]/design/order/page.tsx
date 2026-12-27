"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import CheckoutForm from "@/components/shop/checkout-form";
import { ColorStrip } from "@/components/shop/color-strip";
import { OrderLine } from "@/components/shop/order-line";
import { sizeLabel } from "@/components/shop/print";
import { PrintPile } from "@/components/shop/print-pile";
import { Steps } from "@/components/shop/steps";
import type { Locales } from "@/i18n/locales";
import { Link, useRouter } from "@/i18n/navigation";
import { EmptyOrder } from "../parts";
import { delivery, getSize, linePrice, printCount } from "../sample";
import { useCopy, useDesign } from "../state";

export default function OrderScreen() {
  const { t, money } = useCopy();
  const locale = useLocale() as Locales;
  const order = useTranslations("Order");
  const item = useTranslations("OrderItem");
  const { lines, editLine, removeLine, reset } = useDesign();
  const router = useRouter();
  const [sent, setSent] = useState(false);

  if (sent)
    return (
      <div className="overflow-hidden rounded-[1.25rem] bg-[var(--surface)]">
        <ColorStrip />
        <div
          className="flex flex-col items-start gap-3 p-6 xs:p-9"
          role="status"
        >
          <PrintPile photos={lines.flatMap((line) => line.photos)} />
          <h1>{t.done.title}</h1>
          <p>{t.done.text}</p>
          <button
            type="button"
            className="btn btn-main"
            onClick={() => {
              reset();
              router.push("/design/home");
            }}
          >
            {t.done.again}
          </button>
        </div>
      </div>
    );

  const header = (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-x-4">
      <h1>{order("title")}</h1>
      <Link href="/design/photos" className="text-link font-semibold">
        {order("addItem")}
      </Link>
    </div>
  );
  if (!lines.length)
    return (
      <>
        <Steps current={0} />
        {header}
        <EmptyOrder />
      </>
    );

  const total = lines.reduce((sum, line) => sum + linePrice(line), 0);
  return (
    <CheckoutForm
      header={header}
      back={() => {
        editLine(lines.at(-1)!);
        router.push("/design/photos");
      }}
      locale={locale}
      config={delivery}
      subtotal={total * 100}
      storageKey="pixea.design"
      cartKey="design"
      firstItem=""
      revision={String(total)}
      bankRevision=""
      terms="design"
      email=""
      phone=""
      place={async () => ({ id: "design" })}
      onPlaced={() => {
        setSent(true);
        window.scrollTo(0, 0);
      }}
      items={lines.map((line) => (
        <OrderLine
          key={line.id}
          name={t.products[line.product][0]}
          details={[
            `${sizeLabel(getSize(line.size), locale)} cm · ${item("printCount", { count: printCount(line) })}`,
          ]}
          photos={line.photos.map((photo) => ({
            ...photo,
            copies: photo.copies ?? 1,
          }))}
          price={money(linePrice(line))}
          actions={
            <>
              <button
                type="button"
                className="text-link"
                onClick={() => {
                  editLine(line);
                  router.push("/design/photos");
                }}
              >
                {item("edit")}
              </button>
              <button
                type="button"
                className="text-link !text-[var(--muted)]"
                onClick={() => removeLine(line.id)}
              >
                {order("removeItem")}
              </button>
            </>
          }
        />
      ))}
    />
  );
}

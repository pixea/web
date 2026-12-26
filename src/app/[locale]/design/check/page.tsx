"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState, type ReactNode } from "react";
import { ColorStrip } from "@/components/shop/color-strip";
import { PrintPile } from "@/components/shop/print-pile";
import { Link, useRouter } from "@/i18n/routing";
import { sizeLabel } from "@/components/shop/print";
import { Steps } from "@/components/shop/steps";
import { EmptyOrder } from "../parts";
import { getSize, linePrice } from "../sample";
import { useCopy, useDesign } from "../state";

function Section({
  title,
  change,
  children,
}: {
  title: string;
  change?: { href: "/design/order" | "/design/delivery"; label: string };
  children: ReactNode;
}) {
  return (
    <section className="border-b border-[var(--line)] py-4">
      <div className="flex items-center justify-between gap-4">
        <h2>{title}</h2>
        {change && (
          <Link
            href={change.href}
            aria-label={`${change.label}: ${title}`}
            className="text-link"
          >
            {change.label}
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

export default function CheckScreen() {
  const { t, money } = useCopy();
  const locale = useLocale();
  const print = useTranslations("Print");
  const { lines, details, reset } = useDesign();
  const router = useRouter();
  const [sent, setSent] = useState(false);

  if (sent)
    return (
      <div className="overflow-hidden rounded-[1.25rem] bg-[var(--surface)]">
        <ColorStrip  />
        <div className="flex flex-col items-start gap-3 p-6 xs:p-9" role="status">
          <PrintPile photos={lines.flatMap((line) => line.photos)} />
          <h1>{t.check.done}</h1>
          <p>{t.check.doneText}</p>
          <button
            type="button"
            className="btn btn-main"
            onClick={() => {
              reset();
              router.push("/design/home");
            }}
          >
            {t.check.again}
          </button>
        </div>
      </div>
    );

  const total = lines.reduce((sum, line) => sum + linePrice(line), 0);
  return (
    <>
      <Steps current={2} />
      <h1 className="mb-3">{t.check.title}</h1>
      {!lines.length ? (
        <EmptyOrder />
      ) : !details.complete ? (
        <div className="panel flex flex-col items-start gap-5">
          <p>{t.check.missing}</p>
          <Link href="/design/delivery" className="btn btn-main">
            {t.check.toDelivery}
          </Link>
        </div>
      ) : (
        <div className="max-w-xl">
          <Section
            title={t.check.items}
            change={{ href: "/design/order", label: t.check.change }}
          >
            <ul>
              {lines.map((line) => (
                <li key={line.id} className="flex flex-wrap items-center gap-x-5">
                  <PrintPile photos={line.photos} />
                  <span className="min-w-36 flex-1">
                    {t.products[line.product][0]}
                    <span className="block text-[var(--muted)]">
                      {sizeLabel(getSize(line.size), locale)} cm
                    </span>
                  </span>
                  <strong className="tabular-nums">{money(linePrice(line))}</strong>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            title={print("delivery")}
            change={{ href: "/design/delivery", label: t.check.change }}
          >
            <p>{t.delivery.methods[details.method][0]}</p>
            <p className="break-words text-[var(--muted)]">
              {details.method === "shop"
                ? t.delivery.methods.shop[1]
                : details.address}
            </p>
          </Section>
          <Section
            title={t.check.contact}
            change={{ href: "/design/delivery", label: t.check.change }}
          >
            <p className="break-words">
              {details.name}
              <br />
              {details.email}
              <br />
              {details.phone}
            </p>
          </Section>
          <Section title={t.check.payment}>
            <p className="text-[var(--muted)]">{t.check.paymentNote}</p>
          </Section>
          <div className="flex flex-wrap items-center justify-between gap-4 pt-6">
            <p>
              <span className="block text-sm text-[var(--muted)]">{print("total")}</span>
              <strong className="text-2xl leading-tight tabular-nums">{money(total)}</strong>
            </p>
            <button
              type="button"
              className="btn btn-main"
              onClick={() => {
                setSent(true);
                window.scrollTo(0, 0);
              }}
            >
              {t.check.send}
            </button>
          </div>
        </div>
      )}
    </>
  );
}

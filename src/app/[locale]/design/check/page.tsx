"use client";

import { Button } from "@radix-ui/themes";
import { CheckCircleIcon } from "@heroicons/react/24/outline";
import { useState, type ReactNode } from "react";
import { ColorStrip } from "@/components/shop/color-strip";
import { PrintPile } from "@/components/shop/print-pile";
import { Link, useRouter } from "@/i18n/routing";
import { EmptyOrder, h1, h2, mainButton, panel, Steps, textLink } from "../parts";
import { linePrice } from "../sample";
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
    <section className="border-b border-gray-6 py-5">
      <div className="flex items-center justify-between gap-4">
        <h2 className={h2}>{title}</h2>
        {change && (
          <Link
            href={change.href}
            aria-label={`${change.label}: ${title}`}
            className={textLink}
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
  const { lines, details, reset } = useDesign();
  const router = useRouter();
  const [sent, setSent] = useState(false);

  if (sent)
    return (
      <div className="overflow-hidden rounded-5 bg-blue-3">
        <ColorStrip className="h-2" />
        <div className="flex flex-col items-start gap-4 p-6 xs:p-10" role="status">
          <CheckCircleIcon aria-hidden className="size-14 text-blue-11" />
          <h1 className={h1}>{t.check.done}</h1>
          <p>{t.check.doneText}</p>
          <Button
            size="4"
            className={mainButton}
            onClick={() => {
              reset();
              router.push("/design/home");
            }}
          >
            {t.check.again}
          </Button>
        </div>
      </div>
    );

  const total = lines.reduce((sum, line) => sum + linePrice(line), 0);
  return (
    <>
      <Steps current={2} />
      <h1 className={h1 + " mb-4"}>{t.check.title}</h1>
      {!lines.length ? (
        <EmptyOrder />
      ) : !details.complete ? (
        <div className={panel + " flex flex-col items-start gap-5"}>
          <p>{t.check.missing}</p>
          <Button size="4" className={mainButton} asChild>
            <Link href="/design/delivery">{t.check.toDelivery}</Link>
          </Button>
        </div>
      ) : (
        <div className="max-w-2xl">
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
                    <span className="block text-gray-11">
                      {line.size.replace("x", " × ")} cm
                    </span>
                  </span>
                  <strong className="tabular-nums">{money(linePrice(line))}</strong>
                </li>
              ))}
            </ul>
          </Section>
          <Section
            title={t.order.delivery}
            change={{ href: "/design/delivery", label: t.check.change }}
          >
            <p>{t.delivery.methods[details.method][0]}</p>
            <p className="break-words text-gray-11">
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
            <p className="text-gray-11">{t.check.paymentNote}</p>
          </Section>
          <div className="flex flex-wrap items-center justify-between gap-4 pt-6">
            <p>
              <span className="block text-base text-gray-11">{t.order.total}</span>
              <strong className="text-3xl leading-tight">{money(total)}</strong>
            </p>
            <Button
              size="4"
              className={mainButton}
              onClick={() => {
                setSent(true);
                window.scrollTo(0, 0);
              }}
            >
              {t.check.send}
            </Button>
          </div>
        </div>
      )}
    </>
  );
}

import CorrectionPanel from "@/components/corrections/panel";
import { ArrowDownTrayIcon } from "@heroicons/react/24/outline";
import { Button, Container, Heading } from "@radix-ui/themes";
import Image from "next/image";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getPathname, Link } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import { findOrder } from "@/shop/orders";
import { fitsZip } from "@/shop/archive";
import { staff } from "../labels";
import { missingPhotos, printJob } from "../photos";
import RewardLine from "@/components/reward-line";
import Materials from "./materials";
import Settlement from "./form";
import Fulfilment from "./fulfilment";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const { id } = await params;
  if ((await auth())?.user.role !== "admin") {
    const path = getPathname({
      locale,
      href: { pathname: "/orders/[id]", params: { id } },
    });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const order = await findOrder(id);
  if (!order) notFound();
  const t = staff[locale];
  const labels = copy[locale];
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  const { checkout, destination, deliveryFee, paymentFee, lines } =
    order.snapshot;
  const { entries, originals } = printJob(order, locale);
  const missing = await missingPhotos(originals);
  const download = "/api/staff/orders/" + id;
  return (
    <Container className="w-full" size="3" mt="5">
      <Link href="/orders" className="text-sm text-blue-11 hover:underline">
        ← {t.title}
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div>
          <Heading size="7">
            {labels.order} #{order.reference}
          </Heading>
          <p className="mt-1 text-sm text-gray-11">
            <time dateTime={order.created}>
              {date.format(new Date(order.created))}
            </time>
            {" · "}
            {labels.status[order.status]}
          </p>
        </div>
        {missing.size || !fitsZip(entries) ? (
          <p role="alert" className="text-red-11">
            {missing.size ? t.partial : t.large}
          </p>
        ) : (
          <Button size="3" asChild>
            <a href={download + "?archive=1&locale=" + locale}>
              <ArrowDownTrayIcon className="size-5" />
              {t.download}
            </a>
          </Button>
        )}
      </div>
      <CorrectionPanel order={order} staff />
      <div className="mt-6 grid gap-5 border-y border-gray-6 py-5 sm:grid-cols-2">
        <section>
          <Heading as="h2" size="4">
            {labels[checkout.delivery]}
          </Heading>
          <p className="mt-1 break-words">{destination}</p>
          <a
            className="mt-2 block break-all text-blue-11 hover:underline"
            href={"mailto:" + order.email}
          >
            {order.email}
          </a>
          <a
            className="block py-1 text-blue-11 hover:underline"
            href={"tel:" + checkout.phone.replace(/[^\d+]/g, "")}
          >
            {checkout.phone}
          </a>
        </section>
        <section>
          <Heading as="h2" size="4">
            {labels[checkout.payment]} · {money(order.total, locale)}
          </Heading>
          {checkout.payment === "transfer" && (
            <p className="mt-1">
              {labels.reference} {order.reference}
            </p>
          )}
          {order.paid ? (
            <p className="mt-1 font-medium text-green-11">
              {labels.received}
              {order.settledAt &&
                " · " + date.format(new Date(order.settledAt))}
            </p>
          ) : (
            <>
              <p className="mt-1">
                {checkout.payment === "collection" ? t.collect : t.waiting}
              </p>
              <Settlement
                id={id}
                method={checkout.payment}
                cents={order.total}
                locale={locale}
              />
            </>
          )}
        </section>
      </div>
      {lines.map((line, i) => (
        <section key={line.item.id} className="border-b border-gray-6 py-5">
          <div className="flex items-start justify-between gap-2">
            <Heading as="h2" size="4">
              {i + 1}. {line.name[locale]}
            </Heading>
            <strong className="whitespace-nowrap">
              {money(line.beforeReward ?? line.cents, locale)}
            </strong>
          </div>
          <p className="mb-3 mt-1 break-words text-sm text-gray-11">
            {[
              line.item.size.dimensions.join(" × ") + " mm",
              ...line.options[locale],
              ...new Set(
                line.item.files.items.flatMap((file) => {
                  const source = file.metadata;
                  if (
                    !file.s3Key.startsWith("gallery/") ||
                    typeof source?.gallery !== "string"
                  )
                    return [];
                  return [
                    [source.studio, source.gallery].filter(Boolean).join(" · "),
                  ];
                }),
              ),
              (line.perPhoto ? t.copies : t.units) + ": " + line.quantity,
            ].join(" · ")}
          </p>
          <ul className="grid gap-3 sm:grid-cols-2">
            {originals
              .filter((file) => file.line === i)
              .map(({ key, copies, photo }) => {
                const source = line.item.files.items[photo];
                const url = download + "?line=" + i + "&photo=" + photo;
                return (
                  <li key={photo} className="flex min-w-0 items-center gap-3">
                    {source.hasThumbnail && !missing.has(key) && (
                      <Image
                        unoptimized
                        src={url + "&preview=1"}
                        width={80}
                        height={80}
                        alt=""
                        className="size-20 rounded-2 bg-gray-3 object-contain"
                      />
                    )}
                    <div className="min-w-0">
                      <p className="break-all">
                        {photo + 1}. {source.name}
                      </p>
                      <div className="mt-1 flex flex-wrap gap-3 text-sm">
                        {line.perPhoto && (
                          <strong>
                            {t.copies}: {copies}
                          </strong>
                        )}
                        {missing.has(key) ? (
                          <span className="text-red-11">{t.missing}</span>
                        ) : (
                          <a className="text-blue-11 underline" href={url}>
                            {t.source}
                          </a>
                        )}
                      </div>
                    </div>
                  </li>
                );
              })}
          </ul>
        </section>
      ))}
      {order.snapshot.reward && (
        <div className="ml-auto mt-4 max-w-md">
          <RewardLine reward={order.snapshot.reward} locale={locale} />
        </div>
      )}
      <dl className="ml-auto mt-4 grid max-w-sm grid-cols-[1fr_auto] gap-2 text-right">
        <dt>{labels.delivery}</dt>
        <dd>{money(deliveryFee, locale)}</dd>
        {paymentFee > 0 && (
          <>
            <dt>{t.charge}</dt>
            <dd>{money(paymentFee, locale)}</dd>
          </>
        )}
        <dt className="text-lg font-semibold">{labels.total}</dt>
        <dd className="text-lg font-semibold">{money(order.total, locale)}</dd>
      </dl>
      <Fulfilment order={order} />
      <Materials order={order} locale={locale} />
    </Container>
  );
}

import { printCrop } from "@/utils/photo-fit";
import CorrectionPanel from "@/components/corrections/panel";
import StaffHeading from "../heading";
import {
  ArrowDownTrayIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  PhoneIcon,
  CreditCardIcon,
  TruckIcon,
} from "@heroicons/react/24/outline";
import { Badge, Button, Callout, Heading } from "@radix-ui/themes";
import Image from "next/image";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { getPathname } from "@/i18n/routing";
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
  const canDownload = !missing.size && fitsZip(entries);
  return (
    <div className="my-5 w-full max-w-5xl">
      <StaffHeading
        back={{ href: "/orders", label: t.title }}
        title={labels.order + " #" + order.reference}
      >
        {canDownload && (
          <Button size="3" asChild>
            <a href={download + "?archive=1&locale=" + locale}>
              <ArrowDownTrayIcon className="size-5" />
              {t.download}
            </a>
          </Button>
        )}
      </StaffHeading>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-11">
        <time dateTime={order.created}>
          {date.format(new Date(order.created))}
        </time>
        <Badge size="2">{labels.status[order.status]}</Badge>
        <a
          href="#delivery"
          className="py-1 font-medium text-blue-11 hover:underline md:hidden"
        >
          {labels.delivery} · {labels.payment}
        </a>
      </div>
      {!canDownload && (
        <Callout.Root role="alert" color="red" highContrast mt="4">
          <Callout.Text>{missing.size ? t.partial : t.large}</Callout.Text>
        </Callout.Root>
      )}
      <CorrectionPanel order={order} staff />
      <div className="my-6 grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_22rem] md:gap-12">
        <div className="min-w-0 border-t border-gray-6">
          {lines.map((line, i) => (
            <section key={line.item.id} className="border-b border-gray-6 py-6">
              <div className="flex items-start justify-between gap-2">
                <Heading as="h2" size="5" className="min-w-0 break-words">
                  {i + 1}. {line.name[locale]}
                </Heading>
                <strong className="whitespace-nowrap">
                  {money(line.beforeReward ?? line.cents, locale)}
                </strong>
              </div>
              <p className="mb-4 mt-1 break-words text-sm text-gray-11">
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
                        [source.studio, source.gallery]
                          .filter(Boolean)
                          .join(" · "),
                      ];
                    }),
                  ),
                  (line.perPhoto ? t.copies : t.units) + ": " + line.quantity,
                ].join(" · ")}
              </p>
              {line.item.comment && (
                <div className="mb-4 break-words">
                  <strong>
                    {locale === "sk"
                      ? "Poznámka k objednávke"
                      : "Order comment"}
                  </strong>
                  <p className="whitespace-pre-wrap">{line.item.comment}</p>
                </div>
              )}
              <ul className="grid gap-4 xs:grid-cols-2">
                {originals
                  .filter((file) => file.line === i)
                  .map(({ key, copies, photo }) => {
                    const source = line.item.files.items[photo];
                    const crop = printCrop(
                      source,
                      line.item.size.dimensions,
                      locale,
                    );
                    const url = download + "?line=" + i + "&photo=" + photo;
                    return (
                      <li
                        key={photo}
                        className="flex min-w-0 items-center gap-3"
                      >
                        {source.hasThumbnail && !missing.has(key) && (
                          <Image
                            unoptimized
                            src={url + "&preview=1"}
                            width={120}
                            height={96}
                            alt=""
                            className="h-24 w-28 max-w-[42%] rounded-2 bg-gray-2 object-contain"
                          />
                        )}
                        <div className="min-w-0">
                          <p className="break-all text-sm font-medium">
                            {photo + 1}. {source.name}
                          </p>
                          {crop && (
                            <p className="mt-1 text-sm font-semibold">{crop}</p>
                          )}
                          <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
                            {line.perPhoto && (
                              <strong>
                                {t.copies}: {copies}
                              </strong>
                            )}
                            {missing.has(key) ? (
                              <span className="text-red-12">{t.missing}</span>
                            ) : (
                              <a
                                className="inline-flex items-center gap-1 py-1 text-blue-11 hover:underline"
                                href={url}
                                aria-label={
                                  t.source +
                                  " " +
                                  (photo + 1) +
                                  " · " +
                                  source.name
                                }
                              >
                                <ArrowDownTrayIcon className="size-4" />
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
          <dl className="ml-auto mt-4 grid max-w-xs grid-cols-[1fr_auto] gap-x-8 gap-y-2 text-right tabular-nums">
            <dt>{labels.delivery}</dt>
            <dd>{money(deliveryFee, locale)}</dd>
            {paymentFee > 0 && (
              <>
                <dt>{t.charge}</dt>
                <dd>{money(paymentFee, locale)}</dd>
              </>
            )}
            <dt className="text-lg font-semibold">{labels.total}</dt>
            <dd className="text-lg font-semibold">
              {money(order.total, locale)}
            </dd>
          </dl>
        </div>
        <aside
          id="delivery"
          className="min-w-0 scroll-mt-24 space-y-5 rounded-4 bg-gray-2 p-5"
        >
          <section>
            <Heading as="h2" size="4" className="flex items-center gap-2">
              <TruckIcon className="size-5" /> {labels[checkout.delivery]}
            </Heading>
            <p className="mt-2 break-words">{destination}</p>
            <a
              className="mt-1 flex items-center gap-2 break-all py-1 text-blue-11 hover:underline"
              href={"mailto:" + order.email}
            >
              <EnvelopeIcon className="size-4 shrink-0" /> {order.email}
            </a>
            <a
              className="flex items-center gap-2 py-1 text-blue-11 hover:underline"
              href={"tel:" + checkout.phone.replace(/[^\d+]/g, "")}
            >
              <PhoneIcon className="size-4 shrink-0" /> {checkout.phone}
            </a>
          </section>
          <section className="border-t border-gray-6 pt-5">
            <Heading as="h2" size="4" className="flex items-center gap-2">
              <CreditCardIcon className="size-5" /> {labels[checkout.payment]}{" "}
              <span className="ml-auto">{money(order.total, locale)}</span>
            </Heading>
            {checkout.payment === "transfer" && (
              <p className="mt-2 text-sm text-gray-11">
                {labels.reference} {order.reference}
              </p>
            )}
            {order.paid ? (
              <p className="mt-1 flex items-center gap-2 font-medium text-green-12">
                <CheckCircleIcon className="size-5 shrink-0" />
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
          <Fulfilment order={order} />
        </aside>
      </div>
      <Materials order={order} locale={locale} />
    </div>
  );
}

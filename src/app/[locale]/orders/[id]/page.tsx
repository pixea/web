import { can } from "@/lib/acl";
import { FieldLabel } from "@/components/field-label";
import { credited } from "@/shop/invoices/ledger";
import Documents from "@/components/invoices/documents";
import { cancelOrder, holdOrder } from "@/shop/production";
import getDb from "@/db";
import { printCrop } from "@/utils/photo-fit";
import CorrectionPanel from "@/components/corrections/panel";
import StaffHeading from "../heading";
import {
  ArrowDownTrayIcon,
  CheckCircleIcon,
  EnvelopeIcon,
  PhoneIcon,
  PhotoIcon,
  CreditCardIcon,
  TruckIcon,
} from "@heroicons/react/24/outline";
import { Badge, Button, Callout, Heading, TextArea } from "@radix-ui/themes";
import {
  PrintPreview,
  PrintReview,
} from "@/components/corrections/print-preview";
import { enabled, requests } from "@/shop/corrections/records";
import { getLocale } from "next-intl/server";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/auth";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy, money } from "@/shop/copy";
import { findOrder } from "@/shop/orders";
import { fitsZip } from "@/shop/archive";
import { staff } from "@/shop/staff-labels";
import { missingPhotos, printJob } from "@/shop/print-job";
import RewardLine from "@/components/reward-line";
import Materials from "./materials";
import PhotoDetails from "./photo-details";
import Settlement from "./form";
import Fulfilment from "./fulfilment";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const { id } = await params;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({
      locale,
      href: { pathname: "/orders/[id]", params: { id } },
    });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const order = await findOrder(id);
  if (!order) notFound();
  const { revision, photoHold } = order;
  const adjusted = !order.paid && (await credited(getDb().$client, id));
  const t = staff[locale];
  const labels = copy[locale];
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  const { checkout, destination, deliveryFee, paymentFee, lines } =
    order.snapshot;
  const packet =
    checkout.delivery === "zbox" && checkout.recipient
      ? await getDb()
          .$client.prepare(
            "SELECT state,barcode,created FROM packetaDraft WHERE orderId=?",
          )
          .bind(id)
          .first<{ state: string; barcode: string | null; created: number }>()
      : null;
  const { entries, originals } = printJob(order, locale);
  const sk = locale === "sk";
  const { results: margins } = await getDb()
    .$client.prepare(
      `SELECT m.photographerId,p.name,m.percent,sum(m.cents) amount FROM studioMargin m
    LEFT JOIN photographer p ON p.userId=m.photographerId WHERE orderId=? GROUP BY m.photographerId,m.percent`,
    )
    .bind(id)
    .all<{
      photographerId: string;
      name: string | null;
      percent: number;
      amount: number;
    }>();
  const expired =
    order.photoExpires !== null &&
    order.photoExpires <= new Date().getTime() &&
    !order.photoHold;
  const sourceKeys = JSON.stringify(originals.map((x) => x.key));
  const cleanup = expired
    ? await getDb()
        .$client.prepare(
          `SELECT count(*) FILTER(WHERE state='failed') failed,count(*) FILTER(WHERE state='deleted') removed,max(since) last
    FROM retentionLog WHERE key IN (SELECT 'original/'||value FROM json_each(?) UNION SELECT 'thumbnail/'||value FROM json_each(?))`,
        )
        .bind(sourceKeys, sourceKeys)
        .first<{ failed: number; removed: number; last: number }>()
    : null;
  const [missing, history] = await Promise.all([
    expired ? new Set(originals.map((x) => x.key)) : missingPhotos(originals),
    !order.cancelledAt && !expired ? requests(id) : [],
  ]);
  const corrections = enabled() ? history : [];
  const pendingCorrection = history.some((request) => !request.submittedAt);
  async function recordCancellation(form: FormData) {
    "use server";
    await cancelOrder(id, revision, form);
  }
  async function toggleHold() {
    "use server";
    await holdOrder(id, photoHold);
  }
  const download = "/api/staff/orders/" + id;
  const byLine = Object.groupBy(
    originals.map((file, index) => ({ ...file, index })),
    (file) => file.line,
  );
  const prints = expired
    ? []
    : originals.map(({ line, photo, key, copies }) => {
        const { item, name, perPhoto } = lines[line];
        const file = item.files.items[photo];
        return {
          src: missing.has(key)
            ? undefined
            : download + "?line=" + line + "&photo=" + photo,
          size: item.size.dimensions,
          product: name[locale],
          quantity: (perPhoto ? t.copies : t.units) + ": " + copies,
          file: {
            name: file.name,
            crop: file.crop,
            metadata: {
              width: file.metadata?.width,
              height: file.metadata?.height,
            },
          },
        };
      });
  const unavailable = expired
    ? []
    : originals.filter((file) => missing.has(file.key));
  const canDownload = !expired && !missing.size && fitsZip(entries);
  const archive = canDownload && (
    <Button size="3" asChild>
      <a href={download + "?archive=1&locale=" + locale}>
        <ArrowDownTrayIcon className="size-5" />
        {t.download}
      </a>
    </Button>
  );
  return (
    <div className="my-5 w-full max-w-[1136px]">
      <StaffHeading
        back={{ href: "/orders", label: t.title }}
        title={labels.order + " #" + order.reference}
      >
        {!corrections.length && archive}
      </StaffHeading>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-11">
        <time dateTime={order.created}>
          {date.format(new Date(order.created))}
        </time>
        <Badge
          size="2"
          color={order.cancelledAt ? "red" : undefined}
          highContrast
        >
          {order.cancelledAt
            ? sk
              ? "Zrušená"
              : "Cancelled"
            : labels.status[order.status]}
        </Badge>
        <Link
          prefetch={false}
          href={{
            pathname: "/orders/messages",
            query: { order: order.reference },
          }}
          className="inline-flex items-center gap-1 py-1 font-medium text-blue-11 hover:underline"
        >
          <EnvelopeIcon className="size-4" />
          {sk ? "Správy" : "Messages"}
        </Link>
        <a
          href="#delivery"
          className="py-1 font-medium text-blue-11 hover:underline md:hidden"
        >
          {labels.delivery} · {labels.payment}
        </a>
      </div>
      {cleanup?.failed ? (
        <p role="alert">
          {sk ? "Odstránenie zlyhalo" : "Photo deletion failed"}
        </p>
      ) : cleanup?.removed ? (
        <p>
          {sk ? "Odstránené súbory" : "Files deleted"} · {cleanup.removed} ·{" "}
          {date.format(cleanup.last)}
        </p>
      ) : null}
      {!expired && !canDownload && (
        <Callout.Root role="alert" color="red" highContrast mt="4">
          <Callout.Text>
            {missing.size ? t.partial : t.large}
            {unavailable.length > 0 && (
              <span className="mt-1 grid max-h-40 overflow-auto">
                {unavailable.map(({ line, photo }) => (
                  <a
                    key={line + "." + photo}
                    href={`#photo-${line}-${photo}`}
                    className="w-fit break-all py-2 font-medium underline underline-offset-2"
                  >
                    {line + 1}.{photo + 1} ·{" "}
                    {lines[line].item.files.items[photo].name}
                  </a>
                ))}
              </span>
            )}
          </Callout.Text>
        </Callout.Root>
      )}
      {!order.cancelledAt && !expired && (
        <CorrectionPanel order={order} staff records={corrections} />
      )}
      {corrections.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-gray-6 pt-5">
          <Heading as="h2" size="6">
            {sk ? "Pôvodná objednávka" : "Accepted order"}
          </Heading>
          {archive}
        </div>
      )}
      <div className="my-6 grid items-start gap-8 md:grid-cols-[minmax(0,1fr)_22rem] md:gap-12">
        <PrintReview prints={prints} missing={t.missing}>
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
                  <strong>{t.comment}</strong>
                  <p className="whitespace-pre-wrap">{line.item.comment}</p>
                </div>
              )}
              <ul className="grid gap-4 xs:grid-cols-2">
                {byLine[i]?.map(({ copies, photo, index }) => {
                  const source = line.item.files.items[photo];
                  const crop = printCrop(
                    source,
                    line.item.size.dimensions,
                    locale,
                  );
                  const url = prints[index]?.src;
                  return (
                    <li
                      key={photo}
                      id={`photo-${i}-${photo}`}
                      tabIndex={-1}
                      className="flex min-w-0 scroll-mt-24 items-center gap-3 rounded-2 target:bg-red-2 target:px-2 target:py-1 target:outline target:outline-2 target:outline-offset-4 target:outline-red-7"
                    >
                      {url && (
                        <PrintPreview
                          src={source.hasThumbnail ? url : undefined}
                          index={index}
                          label={`${i + 1}.${photo + 1} · ${source.name}`}
                        />
                      )}
                      <div className="min-w-0">
                        <p className="break-all text-sm font-medium">
                          {photo + 1}. {source.name}
                        </p>
                        <PhotoDetails file={source} locale={locale} />
                        {crop && (
                          <p className="mt-1 text-sm font-semibold">{crop}</p>
                        )}
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 text-sm">
                          {line.perPhoto && (
                            <strong>
                              {t.copies}: {copies}
                            </strong>
                          )}
                          {expired ? null : !url ? (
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
          {margins.map((row) => (
            <div
              key={row.photographerId}
              className="ml-auto mt-4 max-w-md rounded-xl border border-gray-6 p-4 text-sm"
            >
              <div className="flex items-start justify-between gap-3">
                <strong>
                  {sk ? "Marža fotografa" : "Photographer margin"} ·{" "}
                  {row.percent} %
                </strong>
                <strong>{money(row.amount, locale)}</strong>
              </div>
              <p>{row.name || row.photographerId}</p>
              <p className="text-gray-11">
                {order.cancelledAt
                  ? sk
                    ? "Objednávka bola zrušená"
                    : "Order cancelled"
                  : sk
                    ? "Zahrnutá v cene tlače. Klient platí plnú cenu."
                    : "Included in the print price. The client pays full price."}
              </p>
            </div>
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
        </PrintReview>
        <aside
          id="delivery"
          className="min-w-0 scroll-mt-24 space-y-5 rounded-4 bg-gray-2 p-5"
        >
          <section>
            <Heading as="h2" size="4" className="flex items-center gap-2">
              <TruckIcon className="size-5" /> {labels[checkout.delivery]}
            </Heading>
            {checkout.delivery !== "personal" && checkout.recipient && (
              <p>{checkout.recipient}</p>
            )}
            <p className="mt-2 break-words">{destination}</p>
            {checkout.delivery === "zbox" && checkout.recipient && (
              <p className="mt-2 font-semibold">
                Packeta ·{" "}
                {packet?.barcode ??
                  (packet &&
                  (packet.state === "review" ||
                    new Date().getTime() - packet.created > 120000)
                    ? sk
                      ? "Overte zásielku v Packete pred ručným vytvorením."
                      : "Check Packeta before manual submission."
                    : sk
                      ? "Čaká na vytvorenie"
                      : "Awaiting submission")}
              </p>
            )}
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
              <CreditCardIcon className="size-5" />{" "}
              {checkout.delivery === "personal" &&
              checkout.payment === "collection"
                ? labels.payAtPickup
                : labels[checkout.payment]}{" "}
              <span className="ml-auto whitespace-nowrap">
                {!adjusted && money(order.settledCents ?? order.total, locale)}
              </span>
            </Heading>
            {checkout.payment === "transfer" && (
              <p className="mt-2 text-sm text-gray-11">
                {labels.reference} {order.reference}
              </p>
            )}
            {order.cancelledAt ? null : adjusted ? (
              <p className="mt-2 text-sm text-gray-11">
                {sk
                  ? "Po oprave faktúry overte sumu platby."
                  : "Review the payment amount after the invoice correction."}
              </p>
            ) : order.paid ? (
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
          <Documents order={order} locale={locale} staff />
          <Fulfilment order={order} pendingCorrection={pendingCorrection} />
          <form
            action={toggleHold}
            className="grid justify-items-start gap-3 border-t border-gray-6 pt-5"
          >
            <Heading as="h2" size="4" className="flex items-center gap-2">
              <PhotoIcon className="size-5" /> {sk ? "Fotografie" : "Photos"}
            </Heading>
            {order.photoExpires &&
              !expired &&
              !order.photoHold &&
              order.photoExpires <= new Date().getTime() + 7 * 86400000 && (
                <Badge size="2" color="orange" highContrast>
                  {sk ? "Čoskoro vyprší" : "Expiring soon"}
                </Badge>
              )}
            <p>
              {order.photoHold
                ? sk
                  ? "Chránené fotografie"
                  : "Photos on hold"
                : expired
                  ? sk
                    ? "Platnosť fotografií skončila"
                    : "Photo access expired"
                  : order.photoExpires
                    ? (sk ? "Fotografie do " : "Photos available until ") +
                      date.format(order.photoExpires)
                    : sk
                      ? "Fotografie chránené"
                      : "Photos protected"}
            </p>
            {(!expired ||
              order.photoExpires! > new Date().getTime() - 7 * 86400000) && (
              <Button type="submit" size="3" variant="soft">
                {order.photoHold
                  ? sk
                    ? "Zrušiť ochranu"
                    : "Release hold"
                  : sk
                    ? "Chrániť pre reklamáciu"
                    : "Hold for complaint or reprint"}
              </Button>
            )}
          </form>
          {!order.cancelledAt &&
            order.status === "new" &&
            !order.paid &&
            !pendingCorrection && (
              <details className="border-t border-gray-6 pt-3">
                <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center font-medium text-red-11 hover:underline">
                  {sk ? "Zaznamenať zrušenie" : "Record cancellation"}
                </summary>
                <form
                  action={recordCancellation}
                  className="grid justify-items-start gap-3 pt-2"
                >
                  <label className="flex min-h-11 items-center gap-3">
                    <input
                      required
                      name="confirmed"
                      value="yes"
                      type="checkbox"
                      className="size-5 shrink-0"
                    />
                    <span>
                      <FieldLabel required>
                        {sk
                          ? "Potvrdzujem zrušenie. Fotografie budú dostupné ešte 14 dní."
                          : "I confirm cancellation. Photo access ends in 14 days."}
                      </FieldLabel>
                    </span>
                  </label>
                  <label className="grid w-full gap-2 text-sm font-medium">
                    {sk
                      ? "Správa pre zákazníka (nepovinné)"
                      : "Message to customer (optional)"}
                    <TextArea
                      size="3"
                      rows={2}
                      name="message"
                      maxLength={2000}
                    />
                  </label>
                  <Button type="submit" size="3" color="red" highContrast>
                    {sk
                      ? "Zrušiť a poslať e-mail"
                      : "Cancel and email customer"}
                  </Button>
                </form>
              </details>
            )}
        </aside>
      </div>
      <Materials order={order} locale={locale} />
    </div>
  );
}

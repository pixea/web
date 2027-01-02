import {
  Action,
  Card,
  IconAction,
  PageHeading,
  Status,
} from "@/components/workspace-ui";
import { can } from "@/lib/acl";
import { FieldLabel } from "@/components/field-label";
import { credited } from "@/shop/invoices/ledger";
import Documents from "@/components/invoices/documents";
import { cancelOrder, holdOrder } from "@/shop/production";
import getDb from "@/db";
import { printCrop } from "@/utils/photo-fit";
import CorrectionPanel from "@/components/corrections/panel";
import {
  ArrowDownTrayIcon,
  CheckCircleIcon,
  ChevronLeftIcon,
  ChevronRightIcon,
  EnvelopeIcon,
  PhoneIcon,
} from "@heroicons/react/24/outline";
import { TextArea } from "@radix-ui/themes";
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
import { plural } from "@/utils/plural";
import { missingPhotos, printJob } from "@/shop/print-job";
import RewardLine from "@/components/reward-line";
import Materials from "./materials";
import { PhotoDetails, Sharpness } from "./photo-details";
import Settlement from "./form";
import Fulfilment from "./fulfilment";
import OrderMessages from "../order-messages";
import StaffNote from "@/components/staff-note";
import { MarginLevel } from "@/components/margin-level";
import { customerFacts, neighbours } from "@/shop/order-list";
import { readPreferences } from "@/shop/settings/preferences";
import { readNote } from "@/shop/staff-note";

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
  const db = getDb().$client;
  const [note, facts, around, preferences] = await Promise.all([
    readNote(db, { order: id }),
    customerFacts(db, order),
    neighbours(db, order),
    readPreferences(db),
  ]);
  // What the prints bring after their material. Delivery stays out of it.
  const materials = lines.map(
    ({ item }) =>
      (order.materialActuals ?? []).find(({ itemId }) => itemId === item.id) ??
      (order.materialEstimates ?? []).find(({ itemId }) => itemId === item.id),
  );
  const revenue = lines.reduce((sum, { cents }) => sum + cents, 0);
  const cost = materials.every((record) => record)
    ? materials.reduce((sum, record) => sum + record!.cents, 0)
    : undefined;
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
  const reviewing =
    order.status === "new" && !order.cancelledAt && !pendingCorrection;
  const archive = canDownload && (
    <Action kind={reviewing ? "plain" : "main"} asChild>
      <a href={download + "?archive=1&locale=" + locale}>{t.download}</a>
    </Action>
  );
  return (
    <div className="my-5 w-full max-w-[1136px]">
      <PageHeading
        back={{ href: "/orders", label: t.title }}
        title={labels.order + " #" + order.reference}
        status={
          <Status
            tone={
              order.cancelledAt
                ? "danger"
                : order.status === "new"
                  ? "info"
                  : order.status === "delivered"
                    ? "ok"
                    : "quiet"
            }
          >
            {order.cancelledAt
              ? sk
                ? "Zrušená"
                : "Cancelled"
              : labels.status[order.status]}
          </Status>
        }
      >
        {(["previous", "next"] as const).map((way) => {
          const Icon = way === "next" ? ChevronRightIcon : ChevronLeftIcon;
          const label = sk
            ? way === "next"
              ? "Novšia otvorená objednávka"
              : "Staršia otvorená objednávka"
            : way === "next"
              ? "Newer open order"
              : "Older open order";
          return (
            around[way] && (
              <IconAction key={way} label={label} asChild>
                <Link
                  prefetch={false}
                  href={{
                    pathname: "/orders/[id]",
                    params: { id: around[way] },
                  }}
                >
                  <Icon aria-hidden className="size-5" />
                </Link>
              </IconAction>
            )
          );
        })}
        {order.status === "processed" && (
          <Action asChild>
            <Link prefetch={false} href="/orders/production">
              {sk ? "Otvoriť výrobu" : "Open production"}
            </Link>
          </Action>
        )}
        {order.status === "prepared" && (
          <Action asChild>
            <Link
              prefetch={false}
              href={{ pathname: "/orders/dispatch", query: { order: id } }}
            >
              {sk ? "Otvoriť expedíciu" : "Open dispatch"}
            </Link>
          </Action>
        )}
        {reviewing && !corrections.length && archive}
        {reviewing && (
          <Action kind="main" asChild>
            <Link
              prefetch={false}
              href={{ pathname: "/orders/review", query: { order: id } }}
            >
              {sk ? "Skontrolovať fotky" : "Check photos"}
            </Link>
          </Action>
        )}
        {!reviewing && !corrections.length && archive}
      </PageHeading>
      <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-gray-11">
        <time dateTime={order.created}>
          {date.format(new Date(order.created))}
        </time>
        <span>{checkout.recipient || order.email}</span>
        <span className="tabular-nums">{money(order.total, locale)}</span>
        <a href="#delivery" className="text-link md:hidden">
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
      <div className="mt-5">
        <Fulfilment order={order} pendingCorrection={pendingCorrection} />
      </div>
      {!expired && !canDownload && (
        <Card role="alert" tone="danger" className="mt-4">
          <div className="font-medium">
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
          </div>
        </Card>
      )}
      {!order.cancelledAt && !expired && (
        <CorrectionPanel order={order} staff records={corrections} />
      )}
      {corrections.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-gray-6 pt-5">
          <h2>{sk ? "Pôvodná objednávka" : "Accepted order"}</h2>
          {archive}
        </div>
      )}
      <div className="my-5 grid items-start gap-5 md:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          <PrintReview prints={prints} missing={t.missing}>
            {lines.map((line, i) => (
              <section key={line.item.id} className="card mb-5 !block">
                <div className="flex items-start justify-between gap-2">
                  <h2 className="min-w-0 break-words">
                    {i + 1}. {line.name[locale]}
                  </h2>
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
                <ul className="grid items-start gap-x-6 gap-y-4 xs:grid-cols-2">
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
                        className="flex min-w-0 scroll-mt-24 flex-wrap items-center gap-x-3 gap-y-1 rounded-2 target:bg-red-2 target:px-2 target:py-1 target:outline target:outline-2 target:outline-offset-4 target:outline-red-7"
                      >
                        {url && (
                          <PrintPreview
                            src={source.hasThumbnail ? url : undefined}
                            index={index}
                            label={`${i + 1}.${photo + 1} · ${source.name}`}
                          />
                        )}
                        <div className="min-w-0 flex-1">
                          <p className="break-all text-sm font-medium">
                            {photo + 1}. {source.name}
                          </p>
                          <Sharpness
                            file={source}
                            dimensions={line.item.size.dimensions}
                            locale={locale}
                          />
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
                        <PhotoDetails file={source} locale={locale} />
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
          </PrintReview>
          <section id="conversation" className="card mt-5 scroll-mt-24">
            <h2>{sk ? "Správy so zákazníkom" : "Customer messages"}</h2>
            <OrderMessages order={order} locale={locale} recent={6} />
          </section>
          <div className="mt-5">
            <Materials order={order} locale={locale} />
          </div>
        </div>
        <aside id="delivery" className="grid min-w-0 scroll-mt-24 gap-5">
          <section className="card !block">
            <h2>{sk ? "Zákazník" : "Customer"}</h2>
            <p className="mt-2 font-semibold [overflow-wrap:anywhere]">
              {checkout.recipient || order.email}
            </p>
            <p className="text-[0.9375rem] text-[var(--muted)]">
              {facts.orders > 1
                ? (sk
                    ? plural(
                        facts.orders,
                        "objednávka",
                        "objednávky",
                        "objednávok",
                      )
                    : plural(facts.orders, "order", "orders")) +
                  (sk ? " · zaplatené spolu " : " · paid in total ") +
                  money(facts.paid, locale)
                : sk
                  ? "Prvá objednávka"
                  : "First order"}
            </p>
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
            {order.userId && (
              <Link
                prefetch={false}
                className="text-link mt-1 inline-flex min-h-9 items-center"
                href={{ pathname: "/users/[id]", params: { id: order.userId } }}
              >
                {sk ? "Otvoriť zákazníka" : "Open the customer"}
              </Link>
            )}
          </section>
          <section className="card !block">
            <h2>{labels[checkout.delivery]}</h2>
            {checkout.unpriced && (
              <p className="font-semibold">
                {locale === "sk"
                  ? "Ide priamo klientovi fotografa, bez faktúry a cien v balíku."
                  : "Goes straight to the photographer’s client, no invoice or prices in the parcel."}
              </p>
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
          </section>
          <section className="card !block">
            <h2 className="flex items-center gap-2">
              {checkout.delivery === "personal" &&
              checkout.payment === "collection"
                ? labels.payAtPickup
                : labels[checkout.payment]}{" "}
              <span className="ml-auto whitespace-nowrap">
                {!adjusted && money(order.settledCents ?? order.total, locale)}
              </span>
            </h2>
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
          {cost !== undefined && revenue > 0 && (
            <Card title={sk ? "Marža" : "Margin"}>
              <dl className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 tabular-nums">
                <dt>{sk ? "Tlač bez doručenia" : "Prints without delivery"}</dt>
                <dd className="text-right">{money(revenue, locale)}</dd>
                <dt>
                  {order.materialActuals?.length
                    ? sk
                      ? "Materiál"
                      : "Material"
                    : sk
                      ? "Materiál, odhad"
                      : "Material, estimate"}
                </dt>
                <dd className="text-right">{money(cost, locale)}</dd>
                <dt className="font-semibold">
                  {sk ? "Zostáva" : "What’s left"}
                </dt>
                <dd className="flex items-center justify-end gap-2 font-semibold">
                  {money(revenue - cost, locale)}
                  <MarginLevel
                    ratio={(revenue - cost) / revenue}
                    limits={preferences.margin}
                  />
                </dd>
              </dl>
              <a href="#materials" className="text-link">
                {sk ? "Spotreba materiálu" : "Material usage"}
              </a>
            </Card>
          )}
          <StaffNote key={id} subject={{ order: id }} note={note} />
          <form action={toggleHold} className="card justify-items-start">
            <h2>{sk ? "Fotografie" : "Photos"}</h2>
            {order.photoExpires &&
              !expired &&
              !order.photoHold &&
              order.photoExpires <= new Date().getTime() + 7 * 86400000 && (
                <Status tone="warn">
                  {sk ? "Čoskoro sa vymažú" : "Deleted soon"}
                </Status>
              )}
            <p>
              {order.photoHold
                ? sk
                  ? "Automatické vymazanie je vypnuté. Fotky zostanú uložené, kým ho znova nezapnete."
                  : "Automatic deletion is off. The photos stay until you turn it back on."
                : expired
                  ? sk
                    ? "Fotky už nie sú dostupné, ich čas uloženia uplynul."
                    : "The photos are no longer available, their storage time has ended."
                  : order.photoExpires
                    ? (sk
                        ? "Fotky sa automaticky vymažú "
                        : "The photos will be deleted automatically on ") +
                      date.format(order.photoExpires) +
                      "."
                    : sk
                      ? "Fotky sú uložené. Automaticky sa vymažú 60 dní po doručení objednávky."
                      : "The photos are stored. They’re deleted automatically 60 days after delivery."}
            </p>
            {(!expired ||
              order.photoExpires! > new Date().getTime() - 7 * 86400000) && (
              <Action type="submit">
                {order.photoHold
                  ? sk
                    ? "Zapnúť automatické vymazanie"
                    : "Turn on automatic deletion"
                  : sk
                    ? "Nevymazávať fotky"
                    : "Keep the photos"}
              </Action>
            )}
            {!order.photoHold && !expired && (
              <p className="text-sm text-gray-11">
                {sk
                  ? "Hodí sa pri reklamácii alebo keď čakáte na opakovanú tlač."
                  : "Useful for a complaint or when a reprint is on the way."}
              </p>
            )}
          </form>
          {!order.cancelledAt &&
            order.status === "new" &&
            !order.paid &&
            !pendingCorrection && (
              <details className="card !block">
                <summary className="disclose btn btn-quiet !text-[var(--danger)]">
                  {sk ? "Zaznamenať zrušenie" : "Record cancellation"}
                </summary>
                <form
                  action={recordCancellation}
                  className="grid justify-items-start gap-3 pt-4"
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
                  <Action kind="danger" type="submit">
                    {sk
                      ? "Zrušiť a poslať e-mail"
                      : "Cancel and email customer"}
                  </Action>
                </form>
              </details>
            )}
        </aside>
      </div>
    </div>
  );
}

import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import { MagnifyingGlassIcon } from "@heroicons/react/24/outline";
import { Container, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { auth } from "@/auth";
import { LiveRefresh } from "@/components/live-refresh";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { can } from "@/lib/acl";
import { businessCutoff } from "@/shop/attention";
import { copy, money } from "@/shop/copy";
import {
  dispatchQueue,
  findByCode,
  findParcels,
  type Parcel,
} from "@/shop/dispatch-queue";
import { heldChange } from "@/shop/held-change";
import { activeLimits, readPreferences } from "@/shop/settings/preferences";
import { staff } from "@/shop/staff-labels";
import { plural } from "@/utils/plural";
import { amount, OrderLink, size, Thumbnail } from "../print-parts";
import { Spoiled } from "../production/buttons";
import {
  Delivered,
  HandOver,
  Pack,
  UndoSent,
  Unpack,
  type PackStep,
} from "./buttons";

/** Bulk steps stay small enough for one request and one address. */
const batch = 50;

const personal = ({ order }: Parcel) =>
  order.snapshot.checkout.delivery === "personal";
const unpaid = ({ order }: Parcel) => order.hold === "payment";
const collect = ({ order }: Parcel) =>
  order.snapshot.checkout.payment === "collection" && !order.paid;

function Code({ value, url }: { value: string; url?: string }) {
  const number = <span className="tabular-nums">{value}</span>;
  return url ? (
    <a href={url} target="_blank" rel="noreferrer" className="text-link">
      {number}
    </a>
  ) : (
    number
  );
}

export default async function DispatchPage({
  searchParams,
}: {
  searchParams: Promise<{ order?: string; code?: string; done?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  const path = getPathname({ locale, href: "/orders/dispatch" });
  if (!can((await auth())?.user, "backOffice"))
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  const query = await searchParams;
  const text = (value: unknown) => (typeof value === "string" ? value : "");
  const sk = locale === "sk";
  const t = copy[locale];
  const db = getDb().$client;
  const now = new Date().getTime();
  const code = text(query.code).trim();
  const [queue, foundId] = await Promise.all([
    dispatchQueue(db, now),
    code ? findByCode(db, code) : null,
  ]);
  const { toPack, packed, away, awayTotal } = queue;
  const wanted = foundId ?? text(query.order);
  const ready = toPack.filter((parcel) => !parcel.blocked);
  const selected =
    ready.find(({ order }) => order.id === wanted) ??
    // An order asked for that can't be packed is explained instead.
    (wanted || code ? undefined : (ready.find((p) => !unpaid(p)) ?? ready[0]));
  const other =
    wanted && !selected
      ? (await findParcels(db, [wanted], now)).at(0)
      : undefined;
  const doneIds = text(query.done).split(",").filter(Boolean).slice(0, batch);
  const done = (await findParcels(db, doneIds, now)).filter(
    ({ order }) => order.status === "delivery" || order.status === "delivered",
  );
  const held = await Promise.all(done.map(({ order }) => heldChange(order)));
  const undoable = done.filter((_, index) => held[index]);

  const preferences = await readPreferences(db);
  const limits = activeLimits(preferences);
  const late = ({ order, since }: Parcel) => {
    const hours =
      order.status === "prepared"
        ? limits?.prepared
        : order.status === "delivery"
          ? limits?.delivery
          : undefined;
    return (
      !!hours &&
      Date.parse(since) <= businessCutoff(now, hours, preferences.hours)
    );
  };
  const time = new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Europe/Bratislava",
  });
  const when = (value: string) => time.format(new Date(value));
  const labels = (parcels: Parcel[]) =>
    "/api/staff/labels?" +
    new URLSearchParams([
      ["locale", locale],
      ...parcels.map(({ order }) => ["order", order.id]),
    ]);
  const printable = [...ready, ...packed]
    .filter(({ packet }) => packet?.barcode)
    .slice(0, batch);
  const sendable = packed
    .filter((parcel) => !personal(parcel) && !unpaid(parcel))
    .slice(0, batch);

  const tracking = ({ packet, tracking: value }: Parcel) =>
    value && (
      <Code
        value={value}
        url={
          value === packet?.barcode
            ? "https://tracking.packeta.com/" +
              (sk ? "sk" : "en") +
              "/?id=" +
              value
            : undefined
        }
      />
    );
  const payment = (parcel: Parcel) =>
    unpaid(parcel) ? (
      <Status tone="warn">{staff[locale].waiting}</Status>
    ) : (
      collect(parcel) && (
        <Status tone="info">
          {(sk ? "Dobierka " : "Collect ") + money(parcel.order.total, locale)}
        </Status>
      )
    );
  const carrier = ({ order }: Parcel) =>
    ({
      zbox: "Packeta",
      courier: "DPD",
      personal: t.personal,
    })[order.snapshot.checkout.delivery];
  const lateStatus = (parcel: Parcel) =>
    late(parcel) && <Status tone="danger">{sk ? "Mešká" : "Late"}</Status>;

  const label = (parcel: Parcel): PackStep => {
    const { packet } = parcel;
    if (personal(parcel))
      return {
        title: sk ? "Označiť menom" : "Write the name on it",
        detail: parcel.order.recipient || "#" + parcel.order.reference,
        done: sk ? "Je označená" : "Name is on it",
      };
    return {
      title: sk ? "Nalepiť štítok" : "Attach the label",
      detail:
        parcel.order.snapshot.checkout.delivery === "courier"
          ? sk
            ? "DPD, zásielku zadajte ručne"
            : "DPD, enter the parcel there by hand"
          : packet?.barcode
            ? "Packeta " + packet.barcode
            : sk
              ? "Packeta ešte nemá štítok"
              : "No Packeta label yet",
      done: sk ? "Štítok je nalepený" : "Label is attached",
    };
  };
  const packing = (parcel: Parcel) => {
    const { order, packet } = parcel;
    const total = order.jobs.reduce((sum, { line }) => sum + line.quantity, 0);
    const box = order.snapshot.checkout.delivery === "zbox";
    const stuck =
      box &&
      !packet?.barcode &&
      (packet
        ? packet.state === "review" || now - packet.created > 120_000
        : false);
    return (
      <section
        aria-label={sk ? "Teraz balíte" : "Packing now"}
        className="mt-5 grid gap-4 rounded-2xl border-2 border-[var(--brand-yellow)] p-4 sm:p-5"
      >
        <div className="grid gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <h2 className="min-w-0 [overflow-wrap:anywhere]">
              {sk ? "Teraz balíte " : "Packing "}#{order.reference} ·{" "}
              {order.recipient || order.email}
            </h2>
            {payment(parcel)}
            {lateStatus(parcel)}
          </div>
          <p className="[overflow-wrap:anywhere]">
            {t[order.snapshot.checkout.delivery]} · {order.snapshot.destination}
          </p>
        </div>
        <ul className="divide-y divide-[var(--line)] border-y border-[var(--line)]">
          {order.jobs.map((job) => (
            <li
              key={job.itemId}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
                <Thumbnail order={order} job={job} />
                <div className="min-w-0 [overflow-wrap:anywhere]">
                  <p>
                    <strong>{amount(job, sk)}</strong> · {job.line.name[locale]}{" "}
                    {size(job)}
                  </p>
                  <p className="text-[var(--muted)]">
                    {job.line.options[locale].join(", ")}
                  </p>
                  {job.line.item.comment && (
                    <p className="whitespace-pre-wrap">
                      {job.line.item.comment}
                    </p>
                  )}
                </div>
              </div>
              <Spoiled
                job={{ orderId: order.id, itemId: job.itemId }}
                title={`#${order.reference} · ${job.line.name[locale]} ${size(job)}`}
                photos={job.line.item.files.items.map(({ id, name }) => ({
                  id,
                  name,
                }))}
                quantity={job.line.quantity}
                sk={sk}
              />
            </li>
          ))}
        </ul>
        {order.snapshot.checkout.unpriced && (
          <p className="rounded-lg bg-[var(--warn-tint)] p-3 font-semibold">
            {sk
              ? "Ide priamo klientovi fotografa. Nevkladajte faktúru ani nič s cenou."
              : "Goes straight to the photographer’s client. Don’t put in an invoice or any price."}
          </p>
        )}
        {stuck && (
          <p role="status" className="rounded-lg bg-[var(--warn-tint)] p-3">
            {sk
              ? "Packeta zásielku nepotvrdila. Skontrolujte, či tam už je, a až potom ju vytvorte ručne."
              : "Packeta did not confirm the parcel. Check whether it is already there before creating it by hand."}
          </p>
        )}
        <Pack
          key={order.id}
          order={order.id}
          sk={sk}
          tracking={!personal(parcel) && !packet?.barcode}
          steps={[
            {
              title: sk ? "Vložiť výtlačky" : "Put the prints in",
              detail: sk
                ? plural(total, "kus", "kusy", "kusov")
                : plural(total, "piece", "pieces"),
              done: sk ? "Výtlačky sú vložené" : "Prints are in",
            },
            {
              title: sk ? "Chrániť pred ohnutím" : "Protect from bending",
              detail: sk ? "Kartón alebo výplň" : "Cardboard or padding",
              done: sk ? "Sú chránené" : "They are protected",
            },
            label(parcel),
            {
              title: sk ? "Zalepiť" : "Seal it",
              detail: sk ? "Posledný krok" : "The last step",
              done: sk ? "Zabalené" : "Packed",
            },
          ]}
          actions={
            <>
              <Action asChild>
                <Link
                  prefetch={false}
                  href={{ pathname: "/orders/[id]", params: { id: order.id } }}
                >
                  {sk ? "Otvoriť objednávku" : "Open order"}
                </Link>
              </Action>
              {packet?.barcode && (
                <Action asChild>
                  <a href={labels([parcel])} target="_blank">
                    {sk ? "Vytlačiť štítok" : "Print label"}
                  </a>
                </Action>
              )}
            </>
          }
        />
      </section>
    );
  };

  /** What to do with a parcel that is packed or on its way. */
  const steps = (parcel: Parcel) => {
    const { order } = parcel;
    if (order.status === "delivery")
      return (
        <>
          {late(parcel) && (
            <Action asChild>
              <Link
                prefetch={false}
                href={{
                  pathname: "/orders/[id]",
                  params: { id: order.id },
                  hash: "conversation",
                }}
              >
                {sk ? "Napísať" : "Write"}
              </Link>
            </Action>
          )}
          <Delivered order={order.id} sk={sk}>
            {sk ? "Je doručená" : "Delivered"}
          </Delivered>
        </>
      );
    return (
      <>
        <Unpack order={order.id} sk={sk}>
          {sk ? "Rozbaliť" : "Unpack"}
        </Unpack>
        {personal(parcel) ? (
          <Delivered order={order.id} sk={sk}>
            {sk ? "Zákazník si ju prevzal" : "Customer collected it"}
          </Delivered>
        ) : (
          <HandOver orders={[order.id]} sk={sk}>
            {unpaid(parcel)
              ? sk
                ? "Odovzdať aj bez platby"
                : "Hand over without payment"
              : sk
                ? "Odovzdať"
                : "Hand over"}
          </HandOver>
        )}
      </>
    );
  };
  const row = (parcel: Parcel, state: ReactNode, actions: ReactNode) => {
    const { order } = parcel;
    return (
      <li
        key={order.id}
        className="grid min-w-0 gap-3 rounded-xl border border-[var(--line)] bg-[var(--page)] p-3"
      >
        <div className="flex min-w-0 gap-3">
          <Thumbnail order={order} job={order.jobs[0]} />
          <div className="min-w-0 [overflow-wrap:anywhere]">
            <OrderLink order={order} />
            <p>{order.recipient || order.email}</p>
            <p className="text-sm">
              {carrier(parcel)}
              {parcel.tracking && <> · {tracking(parcel)}</>}
            </p>
            {state && (
              <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm empty:hidden">
                {state}
              </div>
            )}
          </div>
        </div>
        {actions && (
          <div className="flex flex-wrap justify-end gap-2.5">{actions}</div>
        )}
      </li>
    );
  };
  const lane = (
    title: string,
    count: number,
    tone: "task" | "note" | "quiet",
    rows: ReactNode[],
    empty: string,
    footer?: ReactNode,
  ) => (
    <Card
      tone={tone}
      className="!content-start"
      title={title}
      action={<strong className="text-xl tabular-nums">{count}</strong>}
    >
      {rows.length ? <ul className="grid gap-2.5">{rows}</ul> : <p>{empty}</p>}
      {footer}
    </Card>
  );

  function explain(parcel: Parcel) {
    const { order, blocked } = parcel;
    const state = blocked
      ? blocked === "correction"
        ? sk
          ? "čaká na opravu od zákazníka."
          : "is waiting for a correction from the customer."
        : sk
          ? "čaká na výtlačok, ktorý treba vytlačiť znova."
          : "is waiting for a print that has to be made again."
      : order.status === "prepared"
        ? sk
          ? "je zabalená a čaká na zvoz."
          : "is packed and waiting for pickup."
        : (sk ? "má stav " : "has the status ") + t.status[order.status] + ".";
    const active =
      order.status === "delivery" || (order.status === "prepared" && !blocked);
    return (
      <Card role="status" tone="quiet" className="mt-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0 [overflow-wrap:anywhere]">
            {sk ? "Objednávka " : "Order "}
            <OrderLink order={order} /> · {order.recipient || order.email}{" "}
            {state}
          </p>
          <div className="ml-auto flex flex-wrap justify-end gap-3">
            {blocked === "reprint" && (
              <Action asChild>
                <Link prefetch={false} href="/orders/production">
                  {sk ? "Otvoriť výrobu" : "Open production"}
                </Link>
              </Action>
            )}
            {active && steps(parcel)}
          </div>
        </div>
      </Card>
    );
  }

  const lateCount = [...toPack, ...packed, ...away].filter(late).length;
  return (
    <Container className="w-full" mt="5">
      <LiveRefresh />
      <PageHeading
        title={sk ? "Expedícia" : "Dispatch"}
        status={
          lateCount > 0 && (
            <Status tone="danger">
              {sk
                ? plural(
                    lateCount,
                    "objednávka mešká",
                    "objednávky meškajú",
                    "objednávok mešká",
                  )
                : plural(lateCount, "order late", "orders late")}
            </Status>
          )
        }
      >
        <form role="search" action={path} className="flex min-w-0 gap-2">
          <TextField.Root
            name="code"
            type="search"
            size="3"
            required
            maxLength={60}
            autoComplete="off"
            className="w-56 min-w-0"
            aria-label={
              sk ? "Číslo objednávky alebo zásielky" : "Order or parcel number"
            }
            placeholder={sk ? "Naskenovať kód" : "Scan a code"}
          />
          <Action type="submit">
            <MagnifyingGlassIcon aria-hidden className="size-5" />
            <span className="sr-only">{sk ? "Hľadať" : "Search"}</span>
          </Action>
        </form>
        {printable.length > 1 && (
          <Action asChild>
            <a href={labels(printable)} target="_blank">
              {sk
                ? `Vytlačiť ${plural(printable.length, "štítok", "štítky", "štítkov")}`
                : `Print ${printable.length} labels`}
            </a>
          </Action>
        )}
      </PageHeading>

      {done.length > 0 && (
        <Card role="status" tone="quiet" className="mt-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 [overflow-wrap:anywhere]">
              {done.length === 1 ? (
                <>
                  {sk ? "Objednávka " : "Order "}
                  <OrderLink order={done[0].order} />{" "}
                  {done[0].order.status === "delivery"
                    ? sk
                      ? "je na ceste."
                      : "is on its way."
                    : sk
                      ? "je doručená."
                      : "is delivered."}
                </>
              ) : sk ? (
                `Odovzdané: ${plural(done.length, "balík", "balíky", "balíkov")}.`
              ) : (
                `Handed over: ${done.length} parcels.`
              )}
            </p>
            {undoable.length > 0 && (
              <UndoSent orders={undoable.map(({ order }) => order.id)} sk={sk}>
                {sk ? "Vrátiť späť" : "Undo"}
              </UndoSent>
            )}
          </div>
        </Card>
      )}

      {code && !foundId && (
        <Card role="status" tone="note" className="mt-5">
          <p className="[overflow-wrap:anywhere]">
            {sk
              ? `K číslu ${code} sme nenašli objednávku.`
              : `No order found for ${code}.`}
          </p>
        </Card>
      )}
      {other && explain(other)}
      {selected && packing(selected)}

      <div className="my-5 grid items-start gap-4 lg:grid-cols-3">
        {lane(
          sk ? "Treba zabaliť" : "To pack",
          toPack.length,
          "note",
          toPack.map((parcel) =>
            row(
              parcel,
              <>
                {parcel === selected ? (
                  <strong>{sk ? "Práve sa balí" : "Being packed"}</strong>
                ) : parcel.blocked ? (
                  <Status tone="warn">
                    {parcel.blocked === "correction"
                      ? sk
                        ? "Čaká na opravu od zákazníka"
                        : "Awaiting correction"
                      : sk
                        ? "Čaká na nový výtlačok"
                        : "Awaiting a reprint"}
                  </Status>
                ) : null}
                {parcel !== selected && payment(parcel)}
                {lateStatus(parcel)}
              </>,
              parcel !== selected && !parcel.blocked && (
                <Action asChild>
                  <Link
                    prefetch={false}
                    href={{
                      pathname: "/orders/dispatch",
                      query: { order: parcel.order.id },
                    }}
                  >
                    {sk ? "Zabaliť" : "Pack"}
                  </Link>
                </Action>
              ),
            ),
          ),
          sk
            ? "Všetko je zabalené. Nové objednávky sem prídu z Výroby."
            : "Everything is packed. New orders come here from Production.",
        )}
        {lane(
          sk ? "Zabalené, čaká na zvoz" : "Packed, waiting for pickup",
          packed.length,
          "task",
          packed.map((parcel) =>
            row(
              parcel,
              <>
                <span>
                  {(sk ? "Zabalené " : "Packed ") + when(parcel.packed!)}
                </span>
                {payment(parcel)}
                {lateStatus(parcel)}
              </>,
              steps(parcel),
            ),
          ),
          sk ? "Zatiaľ tu nič nečaká." : "Nothing is waiting here.",
          sendable.length > 1 && (
            <HandOver
              orders={sendable.map(({ order }) => order.id)}
              kind="main"
              className="justify-self-end"
              sk={sk}
            >
              {sk
                ? `Odovzdať ${plural(sendable.length, "balík", "balíky", "balíkov")}`
                : `Hand over ${sendable.length} parcels`}
            </HandOver>
          ),
        )}
        {lane(
          sk ? "Na ceste" : "On the way",
          awayTotal,
          "quiet",
          away.map((parcel) =>
            row(
              parcel,
              <>
                <span>{(sk ? "Odišla " : "Sent ") + when(parcel.since)}</span>
                {collect(parcel) && payment(parcel)}
                {lateStatus(parcel)}
              </>,
              steps(parcel),
            ),
          ),
          sk ? "Nič nie je na ceste." : "Nothing is on its way.",
          awayTotal > away.length && (
            <Action asChild className="justify-self-end">
              <Link
                prefetch={false}
                href={{ pathname: "/orders", query: { stage: "delivery" } }}
              >
                {sk ? "Zobraziť všetky" : "Show all"}
              </Link>
            </Action>
          ),
        )}
      </div>
    </Container>
  );
}

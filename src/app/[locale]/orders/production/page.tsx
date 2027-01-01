import { Action, Card, PageHeading, Status } from "@/components/workspace-ui";
import { PhotoIcon } from "@heroicons/react/24/outline";
import { Container } from "@radix-ui/themes";
import { DateTime } from "luxon";
import { getLocale } from "next-intl/server";
import Image from "next/image";
import { redirect } from "next/navigation";
import type { ComponentProps } from "react";
import { auth } from "@/auth";
import { LiveRefresh } from "@/components/live-refresh";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import { can } from "@/lib/acl";
import { businessCutoff, stageLimits } from "@/shop/attention";
import { elapsed } from "@/shop/attention-labels";
import { photoUrl } from "@/shop/corrections/photo-url";
import { previewFile } from "@/shop/corrections/records";
import { heldChange } from "@/shop/held-change";
import { archiveLimits, archiveUrl } from "@/shop/print-archive";
import {
  materialNeeds,
  printed,
  printQueue,
  type Job,
  type PrintOrder,
} from "@/shop/print-queue";
import { staff } from "@/shop/staff-labels";
import { plural } from "@/utils/plural";
import {
  Finish,
  Move,
  PrintList,
  Reopen,
  Reprinted,
  Spoiled,
  Start,
} from "./buttons";

type Item = { job: Job; order: PrintOrder };

function amount({ line }: Job, sk: boolean) {
  const n = line.quantity;
  return line.perPhoto
    ? sk
      ? plural(n, "výtlačok", "výtlačky", "výtlačkov")
      : plural(n, "print", "prints")
    : sk
      ? plural(n, "kus", "kusy", "kusov")
      : plural(n, "piece", "pieces");
}

const size = ({ line }: Job) =>
  line.item.size.dimensions.map((mm) => mm / 10).join(" × ") + " cm";

function thumbnail(order: PrintOrder, job: Job, only?: string | null) {
  const photo = job.line.item.files.items.findIndex(
    ({ id, hasThumbnail }) => hasThumbnail && (!only || id === only),
  );
  if (photo < 0 || order.photosGone) return;
  return order.corrected
    ? photoUrl(order.id, previewFile(job.line.item.files.items[photo]))
    : `/api/staff/orders/${order.id}?line=${job.index}&photo=${photo}&preview=1`;
}
function Thumbnail({
  order,
  job,
  photo,
}: {
  order: PrintOrder;
  job?: Job;
  /** One photo instead of the first. */
  photo?: string | null;
}) {
  const src = job && thumbnail(order, job, photo);
  return (
    <span className="grid size-12 shrink-0 place-items-center overflow-hidden rounded-lg bg-[var(--surface)]">
      {src ? (
        <Image
          unoptimized
          src={src}
          alt=""
          width={48}
          height={48}
          className="size-full object-cover"
        />
      ) : (
        <PhotoIcon aria-hidden className="size-5 text-[var(--muted)]" />
      )}
    </span>
  );
}
function OrderLink({ order }: { order: PrintOrder }) {
  return (
    <Link
      prefetch={false}
      href={{ pathname: "/orders/[id]", params: { id: order.id } }}
      className="text-link font-semibold"
    >
      #{order.reference}
    </Link>
  );
}

export default async function ProductionPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; by?: string; done?: string }>;
}) {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice")) {
    const path = getPathname({ locale, href: "/orders/production" });
    redirect(`/${locale}/auth?` + new URLSearchParams({ redirect: path }));
  }
  const query = await searchParams;
  const sk = locale === "sk";
  const t = staff[locale];
  const now = new Date().getTime();
  const today = DateTime.fromMillis(now, { zone: "Europe/Bratislava" })
    .startOf("day")
    .toMillis();
  const orders = await printQueue(getDb().$client, today, now);
  const items: Item[] = orders.flatMap((order) =>
    order.jobs.map((job) => ({ job, order })),
  );
  const title = ({ job }: Item) => job.line.name[locale] + " " + size(job);
  const options = ({ job }: Item) => job.line.options[locale].join(", ");

  // What is being printed comes first, then the oldest.
  const open = items
    .filter(
      ({ job, order }) => order.status === "processed" && job.state !== "done",
    )
    .sort(
      (a, b) =>
        Number(b.job.state === "printing") - Number(a.job.state === "printing"),
    );
  const finished = items
    .filter(({ job }) => job.finished && Date.parse(job.finished) >= today)
    .sort((a, b) => b.job.finished!.localeCompare(a.job.finished!));
  const stuck = orders.filter(printed);
  const spoiled = orders.flatMap((order) =>
    order.misprints.map((misprint) => ({
      misprint,
      order,
      job: order.jobs.find(({ itemId }) => itemId === misprint.itemId),
    })),
  );
  const view = query.view === "done" ? "done" : "open";
  const byMaterial = query.by === "material";
  const groups = Object.entries(
    Object.groupBy(open, (item) =>
      byMaterial
        ? [title(item), options(item)].filter(Boolean).join(" · ")
        : "",
    ),
  );

  const hours = stageLimits(process.env.PIXEA_ATTENTION_HOURS)?.processed;
  const cutoff = hours && businessCutoff(now, hours);
  const late = (order: PrintOrder) =>
    !!cutoff && Date.parse(order.since) <= cutoff;
  const lateOrders = new Set(
    open.filter(({ order }) => late(order)).map(({ order }) => order.id),
  ).size;

  // As many ready jobs as one download can hold.
  const ready = open.filter(
    ({ job, order }) => job.state === "waiting" && !order.hold,
  );
  const batch: Item[] = [];
  const photosIn = (list: Item[]) =>
    list.reduce((sum, { job }) => sum + job.line.item.files.items.length, 0);
  for (const item of ready.slice(0, archiveLimits.jobs))
    if (photosIn([...batch, item]) <= archiveLimits.photos) batch.push(item);
  const keys = (list: Item[]) =>
    list.map(({ job: { orderId, itemId } }) => ({ orderId, itemId }));
  const pieces = (perPhoto: boolean) =>
    open.reduce(
      (sum, { job }) =>
        sum + (job.line.perPhoto === perPhoto ? job.line.quantity : 0),
      0,
    );
  const needs = materialNeeds(orders);
  const number = new Intl.NumberFormat(locale, { maximumFractionDigits: 4 });
  const time = new Intl.DateTimeFormat(locale, {
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });

  const card = (item: Item) => {
    const { job, order } = item;
    const key = { orderId: job.orderId, itemId: job.itemId };
    const last =
      !order.misprints.length &&
      order.jobs.every(
        ({ itemId, state }) => itemId === job.itemId || state === "done",
      );
    const full = "w-full";
    return (
      <li key={job.orderId + job.itemId} className="min-w-0">
        <Card className="h-full !content-stretch !grid-rows-[1fr_auto]">
          <div className="grid min-w-0 content-start gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {order.hold === "correction" ? (
                <Status tone="warn">
                  {sk ? "Čaká na opravu od zákazníka" : "Awaiting correction"}
                </Status>
              ) : job.state === "printing" ? (
                <Status tone="busy">{sk ? "Tlačí sa" : "Printing"}</Status>
              ) : order.hold ? (
                <Status tone="warn">{t.waiting}</Status>
              ) : (
                <Status tone="ok">
                  {sk ? "Pripravené na tlač" : "Ready to print"}
                </Status>
              )}
              {late(order) && (
                <Status tone="danger">{sk ? "Mešká" : "Late"}</Status>
              )}
            </div>
            <div>
              <h3 className="text-lg font-semibold [overflow-wrap:anywhere]">
                {title(item)}
              </h3>
              <p className="text-[var(--muted)]">{options(item)}</p>
            </div>
            <p className="flex flex-wrap items-baseline gap-x-2">
              <strong className="text-4xl font-bold leading-none">
                {job.line.quantity}
              </strong>
              <span className="font-semibold">
                {amount(job, sk).replace(/^\d+ /, "")}
              </span>
              <span className="text-[var(--muted)]">
                {sk
                  ? "z " +
                    plural(
                      job.line.item.files.items.length,
                      "fotky",
                      "fotiek",
                      "fotiek",
                    )
                  : "from " +
                    plural(job.line.item.files.items.length, "photo", "photos")}
              </span>
            </p>
            {job.line.item.comment && (
              <p className="whitespace-pre-wrap rounded-lg bg-[var(--note)] px-3 py-2 [overflow-wrap:anywhere]">
                {job.line.item.comment}
              </p>
            )}
            <div className="flex min-w-0 items-center gap-3 border-t border-[var(--line)] pt-3">
              <Thumbnail order={order} job={job} />
              <div className="min-w-0">
                <p className="[overflow-wrap:anywhere]">
                  <OrderLink order={order} /> · {order.recipient || order.email}
                </p>
                <p className="text-sm text-[var(--muted)]">
                  {(sk ? "Vo výrobe " : "In production for ") +
                    elapsed(now, order.since) +
                    (sk ? " pracovného času" : " of working time")}
                  {order.jobs.length > 1 &&
                    (sk
                      ? ` · položka ${job.index + 1} z ${order.jobs.length}`
                      : ` · item ${job.index + 1} of ${order.jobs.length}`)}
                </p>
              </div>
            </div>
          </div>
          <div className="grid gap-2.5">
            {order.hold === "correction" ? (
              <Action asChild className={full}>
                <Link
                  prefetch={false}
                  href={{ pathname: "/orders/[id]", params: { id: order.id } }}
                >
                  {sk ? "Otvoriť objednávku" : "Open order"}
                </Link>
              </Action>
            ) : job.state === "printing" ? (
              <>
                <div className="grid gap-2.5 xs:grid-cols-2 [&>*]:w-full">
                  <Action asChild>
                    <a href={archiveUrl([key], locale)}>
                      {sk ? "Fotky znova" : "Photos again"}
                    </a>
                  </Action>
                  <Spoiled
                    job={key}
                    title={`#${order.reference} · ${title(item)}`}
                    photos={job.line.item.files.items.map(({ id, name }) => ({
                      id,
                      name,
                    }))}
                    quantity={job.line.quantity}
                    sk={sk}
                  />
                </div>
                <Finish job={key} kind="main" className={full} sk={sk}>
                  {sk ? "Označiť hotové" : "Mark as done"}
                </Finish>
                {last && (
                  <p className="text-sm text-[var(--muted)]">
                    {sk
                      ? "Objednávka tým bude celá a presunie sa na odoslanie."
                      : "This completes the order and moves it to dispatch."}
                  </p>
                )}
              </>
            ) : order.hold ? (
              <>
                <Start jobs={[key]} kind="plain" className={full} sk={sk}>
                  {sk ? "Začať aj bez platby" : "Start without payment"}
                </Start>
                <Action asChild className={full}>
                  <Link
                    prefetch={false}
                    href={{
                      pathname: "/orders/[id]",
                      params: { id: order.id },
                    }}
                  >
                    {sk ? "Skontrolovať platbu" : "Check payment"}
                  </Link>
                </Action>
              </>
            ) : (
              <Start jobs={[key]} className={full} sk={sk}>
                {sk ? "Stiahnuť fotky a začať" : "Download photos and start"}
              </Start>
            )}
          </div>
        </Card>
      </li>
    );
  };

  async function undoNotice() {
    const value = typeof query.done === "string" ? query.done : "";
    const at = value.indexOf(":");
    const order = orders.find(({ id }) => id === value.slice(0, at));
    const job = order?.jobs.find(
      ({ itemId }) => itemId === value.slice(at + 1),
    );
    if (!order || job?.state !== "done") return null;
    const moved = order.status !== "processed";
    const held = moved ? await heldChange(order) : undefined;
    const possible = !moved || held?.previous === "processed";
    return (
      <Card role="status" tone="quiet" className="mt-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="min-w-0">
            {sk ? "Objednávka " : "Order "}
            <OrderLink order={order} />{" "}
            {moved
              ? sk
                ? "je vytlačená a pripravená na odoslanie."
                : "is printed and ready for dispatch."
              : sk
                ? "má hotovú ďalšiu položku."
                : "has one more item done."}
          </p>
          {possible && (
            <Reopen job={{ orderId: order.id, itemId: job.itemId }} sk={sk}>
              {sk ? "Vrátiť späť" : "Undo"}
            </Reopen>
          )}
        </div>
      </Card>
    );
  }

  const tab = (
    key: typeof view,
    label: string,
    href: ComponentProps<typeof Link>["href"],
  ) => (
    <Link
      prefetch={false}
      href={href}
      aria-current={view === key ? "page" : undefined}
    >
      {label}
    </Link>
  );
  const totals = [
    pieces(true) &&
      (sk
        ? plural(pieces(true), "výtlačok", "výtlačky", "výtlačkov")
        : plural(pieces(true), "print", "prints")),
    pieces(false) &&
      (sk
        ? plural(pieces(false), "kus", "kusy", "kusov")
        : plural(pieces(false), "piece", "pieces")),
  ].filter(Boolean);
  return (
    <Container className="w-full" mt="5">
      <LiveRefresh />
      <div className="print:hidden">
        <PageHeading
          title={sk ? "Výroba" : "Production"}
          status={
            lateOrders > 0 ? (
              <Status tone="danger">
                {sk
                  ? plural(
                      lateOrders,
                      "objednávka mešká",
                      "objednávky meškajú",
                      "objednávok mešká",
                    )
                  : plural(lateOrders, "order late", "orders late")}
              </Status>
            ) : (
              open.length > 0 &&
              !!hours && (
                <Status tone="ok">
                  {sk ? "Nič nemešká" : "Nothing is late"}
                </Status>
              )
            )
          }
          lead={
            open.length > 0 &&
            (sk ? "Zostáva " : "Left to print: ") +
              totals.join(sk ? " a " : " and ")
          }
        >
          {open.length > 0 && (
            <PrintList>{sk ? "Vytlačiť zoznam" : "Print the list"}</PrintList>
          )}
          {batch.length > 1 && (
            <Start jobs={keys(batch)} sk={sk}>
              {sk
                ? `Stiahnuť a začať ${plural(batch.length, "položku", "položky", "položiek")}`
                : `Download and start ${plural(batch.length, "item", "items")}`}
            </Start>
          )}
        </PageHeading>
        {await undoNotice()}

        {spoiled.length > 0 && (
          <Card
            tone="waste"
            className="mt-5"
            title={
              (sk ? "Vytlačiť znova" : "To print again") +
              " · " +
              spoiled.length
            }
          >
            <ul className="divide-y divide-[var(--waste-line)]">
              {spoiled.map(({ misprint, order, job }) => {
                const photo = job?.line.item.files.items.find(
                  ({ id }) => id === misprint.photo,
                );
                return (
                  <li
                    key={misprint.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
                      <Thumbnail
                        order={order}
                        job={job}
                        photo={misprint.photo}
                      />
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="font-semibold">
                          {job ? title({ job, order }) : misprint.itemId},{" "}
                          {misprint.copies} {sk ? "ks" : "pcs"}
                        </p>
                        <p className="text-[var(--muted)]">
                          <OrderLink order={order} /> · {misprint.reason}
                          {photo && " · " + photo.name}
                        </p>
                      </div>
                    </div>
                    <div className="ml-auto flex flex-wrap justify-end gap-3">
                      {job && !order.photosGone && (
                        <Action asChild>
                          <a
                            href={archiveUrl(
                              [
                                {
                                  orderId: order.id,
                                  itemId: misprint.itemId,
                                },
                              ],
                              locale,
                              photo?.id,
                            )}
                          >
                            {photo
                              ? sk
                                ? "Stiahnuť fotku"
                                : "Download photo"
                              : sk
                                ? "Stiahnuť fotky"
                                : "Download photos"}
                          </a>
                        </Action>
                      )}
                      <Reprinted id={misprint.id} sk={sk}>
                        {sk ? "Je vytlačené" : "It’s printed"}
                      </Reprinted>
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        )}

        {stuck.length > 0 && (
          <Card
            tone="task"
            className="mt-5"
            title={
              sk ? "Vytlačené, čaká na presun" : "Printed, waiting to move on"
            }
          >
            <ul className="divide-y divide-[var(--task-line)]">
              {stuck.map((order) => (
                <li
                  key={order.id}
                  className="flex flex-wrap items-center justify-between gap-3 py-3"
                >
                  <p className="min-w-0 [overflow-wrap:anywhere]">
                    <OrderLink order={order} /> ·{" "}
                    {order.recipient || order.email}
                  </p>
                  <Move orderId={order.id} sk={sk} className="ml-auto">
                    {sk ? "Presunúť na odoslanie" : "Move to dispatch"}
                  </Move>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <nav aria-label={sk ? "Zobrazenie" : "View"} className="tabs mt-5">
          {tab("open", (sk ? "Na tlač" : "To print") + " · " + open.length, {
            pathname: "/orders/production",
            query: byMaterial ? { by: "material" } : {},
          })}
          {tab(
            "done",
            (sk ? "Hotové dnes" : "Done today") + " · " + finished.length,
            { pathname: "/orders/production", query: { view: "done" } },
          )}
        </nav>

        {view === "done" ? (
          finished.length ? (
            <ul className="my-3 divide-y divide-[var(--line)]">
              {finished.map((item) => {
                const { job, order } = item;
                return (
                  <li
                    key={job.orderId + job.itemId}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 flex-1 basis-64 items-center gap-3">
                      <Thumbnail order={order} job={job} />
                      <div className="min-w-0 [overflow-wrap:anywhere]">
                        <p className="font-semibold">
                          {title(item)}, {amount(job, sk)}
                        </p>
                        <p className="text-[var(--muted)]">
                          <OrderLink order={order} /> ·{" "}
                          {sk ? "hotové o " : "done at "}
                          {time.format(new Date(job.finished!))}
                        </p>
                      </div>
                    </div>
                    {(order.status === "processed" ||
                      order.status === "prepared") && (
                      <Spoiled
                        job={{ orderId: job.orderId, itemId: job.itemId }}
                        title={`#${order.reference} · ${title(item)}`}
                        photos={job.line.item.files.items.map(
                          ({ id, name }) => ({ id, name }),
                        )}
                        quantity={job.line.quantity}
                        sk={sk}
                      />
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="py-8 text-[var(--muted)]">
              {sk
                ? "Dnes ešte nič nie je hotové."
                : "Nothing is done yet today."}
            </p>
          )
        ) : open.length ? (
          <>
            {open.length > 1 && (
              <div
                role="group"
                aria-label={sk ? "Zoradenie" : "Order by"}
                className="mt-4 flex w-fit max-w-full rounded-xl bg-[var(--surface)] p-1 font-medium"
              >
                {(
                  [
                    [false, sk ? "Podľa času" : "By time"],
                    [true, sk ? "Podľa formátu" : "By format"],
                  ] as const
                ).map(([on, label]) => (
                  <Link
                    key={label}
                    prefetch={false}
                    href={{
                      pathname: "/orders/production",
                      query: on ? { by: "material" } : {},
                    }}
                    aria-current={byMaterial === on}
                    className="flex min-h-10 items-center rounded-lg px-3 aria-[current=true]:bg-[var(--page)] aria-[current=true]:font-semibold aria-[current=true]:shadow-sm [@media(pointer:coarse)]:min-h-11"
                  >
                    {label}
                  </Link>
                ))}
              </div>
            )}
            {groups.map(([name, list = []]) => (
              <section key={name} className="mt-4">
                {name && (
                  <h2 className="mb-3 [overflow-wrap:anywhere]">{name}</h2>
                )}
                <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                  {list.map(card)}
                </ul>
              </section>
            ))}
          </>
        ) : (
          <p className="py-8 text-[var(--muted)]">
            {sk
              ? "Všetko je vytlačené. Objednávky sa tu objavia po schválení v Kontrole."
              : "Everything is printed. Orders show up here once they pass photo review."}
          </p>
        )}

        {view === "open" && needs.materials.length > 0 && (
          <Card
            className="my-5"
            title={
              sk ? "Koľko materiálu sa ešte minie" : "Material still to be used"
            }
          >
            <dl className="divide-y divide-[var(--line)]">
              {needs.materials.map(({ name, unit, quantity }) => (
                <div
                  key={name + unit}
                  className="flex justify-between gap-4 py-2.5"
                >
                  <dt className="min-w-0 [overflow-wrap:anywhere]">{name}</dt>
                  <dd className="shrink-0 font-semibold tabular-nums">
                    {number.format(quantity)} {unit}
                  </dd>
                </div>
              ))}
            </dl>
            {needs.unknown > 0 && (
              <p className="text-sm text-[var(--muted)]">
                {sk
                  ? `Bez odhadu: ${plural(needs.unknown, "položka", "položky", "položiek")}. Spotrebu nastavíte pri produkte.`
                  : `No estimate for ${plural(needs.unknown, "item", "items")}. Set the usage on the product.`}
              </p>
            )}
          </Card>
        )}
      </div>

      <div className="hidden print:block">
        <h1 className="mb-4">
          {(sk ? "Výroba" : "Production") +
            " · " +
            new Intl.DateTimeFormat(locale, {
              dateStyle: "long",
              timeStyle: "short",
              timeZone: "Europe/Bratislava",
            }).format(now)}
        </h1>
        <table className="w-full border-collapse text-left text-sm [&_:is(td,th)]:border-b [&_:is(td,th)]:border-[var(--edge)] [&_:is(td,th)]:p-2 [&_:is(td,th)]:align-top">
          <thead>
            <tr>
              <th />
              <th>{sk ? "Objednávka" : "Order"}</th>
              <th>{sk ? "Čo vytlačiť" : "What to print"}</th>
              <th>{sk ? "Počet" : "Quantity"}</th>
              <th>{t.comment}</th>
            </tr>
          </thead>
          <tbody>
            {groups.flatMap(([, list = []]) =>
              list.map((item) => (
                <tr
                  key={item.job.orderId + item.job.itemId}
                  className="break-inside-avoid"
                >
                  <td>
                    <span className="block size-4 border border-[var(--ink)]" />
                  </td>
                  <td>#{item.order.reference}</td>
                  <td>
                    <strong>{title(item)}</strong>
                    <br />
                    {options(item)}
                  </td>
                  <td className="whitespace-nowrap">{amount(item.job, sk)}</td>
                  <td className="whitespace-pre-wrap">
                    {item.order.hold === "correction"
                      ? sk
                        ? "Čaká na opravu od zákazníka. "
                        : "Awaiting correction. "
                      : item.order.hold
                        ? t.waiting + ". "
                        : ""}
                    {item.job.line.item.comment}
                  </td>
                </tr>
              )),
            )}
          </tbody>
        </table>
      </div>
    </Container>
  );
}

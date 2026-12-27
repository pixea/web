import { and, desc, eq, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Session } from "next-auth";
import {
  getLocale,
  getFormatter,
  getNow,
  getTranslations,
} from "next-intl/server";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import { sizeLabel, toSize } from "@/components/shop/print";
import getDb from "@/db";
import { orders } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import { getCatalog } from "@/lib/catalog";

type HistoryLine = {
  quantity: number;
  perPhoto: 0 | 1 | null;
  name: string | null;
  dimensions: number[] | null;
};

export default async function History({ user }: { user: Session["user"] }) {
  const t = await getTranslations("Auth.orders");
  const locale = await getLocale();
  const format = await getFormatter();
  const purchases =
    user.verified && user.id && user.email
      ? await getDb()
          .select({
            id: orders.id,
            reference: orders.reference,
            created: orders.created,
            cancelledAt: orders.cancelledAt,
            photoExpires: orders.photoExpires,
            photoHold: orders.photoHold,
            status: orders.status,
            total: orders.total,
            lines: sql<string>`(
              SELECT json_group_array(json_object(
                'quantity', json_extract(value, '$.quantity'),
                'perPhoto', json_extract(value, '$.perPhoto'),
                'name', json_extract(value, ${"$.name." + locale}),
                'dimensions', json_extract(value, '$.item.size.dimensions')
              ))
              FROM json_each(${orders.snapshot}, '$.lines')
            )`.mapWith((value: string): HistoryLine[] => JSON.parse(value)),
          })
          .from(orders)
          .where(
            and(
              isNotNull(orders.snapshot),
              isNotNull(orders.reference),
              isNotNull(orders.total),
              or(
                eq(orders.userId, user.id),
                and(
                  isNull(orders.userId),
                  eq(orders.email, user.email.toLowerCase()),
                ),
              ),
            ),
          )
          .orderBy(desc(orders.created), desc(orders.id))
      : [];
  if (!purchases.length) {
    const canOrder = (await getCatalog()).length > 0;
    const order = await getTranslations("Order");
    return (
      <div className="flex flex-col items-center gap-5 py-12 text-center">
        <p>{t("empty")}</p>
        <Link href={canOrder ? "/order" : "/contact"} className="btn btn-main">
          {canOrder ? t("start") : order("contact")}
        </Link>
      </div>
    );
  }

  const now = await getNow();
  const date = (value: string) =>
    format.dateTime(new Date(value), {
      dateStyle: "medium",
      timeZone: "Europe/Bratislava",
    });

  function summary(lines: HistoryLine[]) {
    let prints = 0;
    let sets = 0;
    const sizes = new Set<string>();
    for (const { quantity, perPhoto, dimensions } of lines) {
      if (!Number.isSafeInteger(quantity) || quantity <= 0 || perPhoto == null)
        return;
      if (perPhoto) prints += quantity;
      else sets += quantity;
      if (
        !Array.isArray(dimensions) ||
        dimensions.length !== 2 ||
        !dimensions.every((n) => Number.isFinite(n) && n > 0)
      )
        return;
      sizes.add(sizeLabel(toSize(dimensions), locale));
    }
    if (!sizes.size) return;
    if (prints && sets)
      return [t("prints", { count: prints }), t("sets", { count: sets })].join(
        " · ",
      );

    const name = lines[0].name;
    let label = t("prints", { count: prints });
    if (sets) {
      label =
        name && lines.every((line) => line.name === name)
          ? `${format.number(sets)} × ${name}`
          : t("sets", { count: sets });
    }
    const size =
      sizes.size === 1
        ? `${[...sizes][0]} cm`.replaceAll(" ", "\u00a0")
        : t("sizes", { count: sizes.size });
    return `${label} · ${size}`;
  }

  return (
    <ul className="divide-y divide-[var(--line)]">
      {purchases.map((order) => {
        const { id, reference, status, cancelledAt, photoExpires, photoHold } =
          order;
        const title = summary(order.lines);
        const active = !cancelledAt && status !== "delivered";
        const archived =
          !photoHold && photoExpires != null && photoExpires <= now.getTime();
        return (
          <li key={id}>
            <Link
              href={{ pathname: "/receipt/[id]", params: { id } }}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 py-5 hover:text-[var(--link)] sm:gap-x-5"
            >
              <span className="font-semibold [overflow-wrap:anywhere]">
                {title ?? t("number", { reference: reference! })}
              </span>
              <span className="font-semibold tabular-nums">
                {format.number(order.total! / 100, {
                  style: "currency",
                  currency: "EUR",
                })}
              </span>
              <ChevronRightIcon className="size-4 text-[var(--muted)]" />
              <span className="col-span-full text-sm text-[var(--muted)] [overflow-wrap:anywhere]">
                <time dateTime={order.created}>{date(order.created)}</time>
                {title && ` · #${reference}`}
              </span>
              <span className="col-span-full flex flex-wrap items-baseline gap-x-1.5 text-sm">
                <span
                  className={
                    active
                      ? "inline-flex items-center gap-1.5 font-semibold text-[var(--link)] before:size-[7px] before:rounded-full before:bg-current"
                      : "font-semibold"
                  }
                >
                  {t(cancelledAt ? "status.cancelled" : `status.${status}`)}
                </span>
                {archived && (
                  <span className="text-[var(--muted)]">· {t("archived")}</span>
                )}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

import { and, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import type { Session } from "next-auth";
import {
  getLocale,
  getFormatter,
  getNow,
  getTranslations,
} from "next-intl/server";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import getDb from "@/db";
import { orders } from "@/db/schema";
import { Link } from "@/i18n/navigation";

export default async function History({ user }: { user: Session["user"] }) {
  const t = await getTranslations("Auth.orders");
  const sk = (await getLocale()) === "sk";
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
  if (!purchases.length)
    return (
      <div className="flex flex-col items-center gap-5 py-12">
        <p>{t("empty")}</p>
        <Link href="/order" className="btn btn-main">
          {t("start")}
        </Link>
      </div>
    );

  const photos = await getTranslations("Retention.history");
  const now = await getNow();
  return (
    <ul className="divide-y divide-[var(--line)]">
      {purchases.map(
        ({
          id,
          reference,
          total,
          status,
          cancelledAt,
          created,
          photoExpires,
          photoHold,
        }) => (
          <li key={id}>
            <Link
              href={{ pathname: "/receipt/[id]", params: { id } }}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-x-2 gap-y-1 py-5 hover:text-[var(--link)] sm:gap-x-5"
            >
              <span className="font-semibold [overflow-wrap:anywhere]">
                {t("number", { reference: reference! })}
              </span>
              <span className="col-start-1 row-start-2 text-sm text-[var(--muted)]">
                <time dateTime={created}>
                  {format.dateTime(new Date(created), {
                    dateStyle: "medium",
                    timeZone: "Europe/Bratislava",
                  })}
                </time>
                {" · "}
                {cancelledAt
                  ? sk
                    ? "Zrušená"
                    : "Cancelled"
                  : t(`status.${status}`)}
                {photoExpires && !photoHold && (
                  <span className="block">
                    {photoExpires <= now.getTime()
                      ? photos("gone")
                      : photos("until", {
                          date: format.dateTime(new Date(photoExpires), {
                            dateStyle: "medium",
                            timeZone: "Europe/Bratislava",
                          }),
                        })}
                  </span>
                )}
              </span>
              <span className="col-start-2 row-start-1 row-span-2 font-semibold tabular-nums">
                {format.number(total! / 100, {
                  style: "currency",
                  currency: "EUR",
                })}
              </span>
              <ChevronRightIcon className="row-start-1 col-start-3 row-span-2 size-4 text-[var(--muted)]" />
            </Link>
          </li>
        ),
      )}
    </ul>
  );
}

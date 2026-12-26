import { and, desc, eq, isNotNull, isNull, or } from "drizzle-orm";
import type { Session } from "next-auth";
import { getFormatter, getTranslations } from "next-intl/server";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import getDb from "@/db";
import { orders } from "@/db/schema";
import { Link } from "@/i18n/routing";

export default async function History({ user }: { user: Session["user"] }) {
  const t = await getTranslations("Auth.orders");
  const format = await getFormatter();
  const purchases =
    user.verified && user.id && user.email
      ? await getDb()
          .select({
            id: orders.id,
            reference: orders.reference,
            created: orders.created,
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
                  eq(orders.email, user.email.toLowerCase())
                )
              )
            )
          )
          .orderBy(desc(orders.created), desc(orders.id))
      : [];
  if (!purchases.length)
    return (
      <div className="flex flex-col items-center gap-2 py-6">
        <p>{t("empty")}</p>
        <Link href="/order" className="text-blue-11 underline">
          {t("start")}
        </Link>
      </div>
    );

  return (
    <ul className="divide-y divide-gray-6">
      {purchases.map(({ id, reference, total, status, created }) => (
        <li key={id}>
          <Link
            href={{ pathname: "/receipt/[id]", params: { id } }}
            className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 py-4 hover:text-blue-11"
          >
            <span className="col-span-2 font-medium">
              {t("number", { reference: reference! })}
            </span>
            <ChevronRightIcon className="row-span-2 size-4" />
            <span className="text-sm text-gray-11">
              <time dateTime={created}>
                {format.dateTime(new Date(created), {
                  dateStyle: "medium",
                  timeZone: "Europe/Bratislava",
                })}
              </time>
              {" · "}
              {t(`status.${status}`)}
            </span>
            <span className="font-semibold">
              {format.number(total! / 100, {
                style: "currency",
                currency: "EUR",
              })}
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

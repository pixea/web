import { useTranslations } from "next-intl";
import { ChevronRightIcon } from "@heroicons/react/24/outline";
import type { Order } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/routing";
import { copy, money } from "@/shop/copy";
import type { Payment } from "@/shop/model";
import { staff } from "./labels";

type Row = Pick<
  Order,
  "id" | "reference" | "total" | "status" | "created" | "paid"
> & { payment: Payment; correction: "waiting" | "submitted" | null };

export default function OrdersTable({
  rows,
  locale,
}: {
  rows: Row[];
  locale: Locales;
}) {
  const t = staff[locale];
  const correctionLabel = useTranslations("Correction");
  const labels = copy[locale];
  const date = new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Europe/Bratislava",
  });
  return (
    <ol className="divide-y divide-gray-6">
      {rows.map(
        (
          { id, reference, total, status, paid, payment, created, correction },
          index,
        ) => (
          <li key={id}>
            {rows[index - 1]?.status !== status && (
              <h2 className="bg-gray-3 px-3 py-2 font-semibold">
                {labels.status[status]}
              </h2>
            )}
            <Link
              href={{ pathname: "/orders/[id]", params: { id } }}
              prefetch={false}
              className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-1 px-3 py-4 hover:bg-gray-2 sm:grid-cols-[1fr_1.2fr_1.5fr_auto_auto]"
            >
              <span className="font-semibold text-blue-11">
                #{reference}
                {correction && (
                  <span className="block text-xs text-gray-12">
                    {correctionLabel(correction)}
                  </span>
                )}
              </span>
              <time
                className="row-start-2 text-sm text-gray-11 sm:row-auto"
                dateTime={created}
              >
                {date.format(new Date(created))}
              </time>
              <span className="row-start-2 text-right text-sm sm:row-auto sm:text-left">
                {paid
                  ? labels.received
                  : payment === "collection"
                    ? t.collect
                    : t.waiting}
              </span>
              <span className="text-right font-medium">
                {money(total!, locale)}
              </span>
              <ChevronRightIcon className="col-start-3 row-span-2 row-start-1 size-4 sm:col-auto sm:row-auto" />
            </Link>
          </li>
        ),
      )}
    </ol>
  );
}

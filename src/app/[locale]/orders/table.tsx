import { useTranslations } from "next-intl";
import {
  CheckCircleIcon,
  ChevronRightIcon,
  ClockIcon,
  TruckIcon,
} from "@heroicons/react/24/outline";
import type { Order } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { copy, money } from "@/shop/copy";
import type { Payment } from "@/shop/model";
import { staff } from "./labels";

type Row = Pick<
  Order,
  "id" | "reference" | "total" | "status" | "cancelledAt" | "created" | "paid"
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
    <ol className="mb-5">
      {rows.map(
        (
          {
            id,
            reference,
            total,
            status,
            cancelledAt,
            paid,
            payment,
            created,
            correction,
          },
          index,
        ) => (
          <li key={id}>
            {rows[index - 1]?.status !== status && (
              <h2 className="mb-1 mt-6 text-lg font-semibold">
                {cancelledAt
                  ? locale === "sk"
                    ? "Zrušená"
                    : "Cancelled"
                  : labels.status[status]}
              </h2>
            )}
            <Link
              href={{ pathname: "/orders/[id]", params: { id } }}
              prefetch={false}
              className="group grid grid-cols-[1fr_1fr_auto] items-center gap-x-2 gap-y-1.5 border-b border-gray-6 py-3.5 hover:bg-blue-2 sm:grid-cols-[1fr_1.2fr_1.5fr_6rem_auto] sm:gap-x-5 sm:px-2"
            >
              <span className="font-semibold tabular-nums text-blue-11 group-hover:underline">
                #{reference}
                {correction && (
                  <span className="block text-xs font-medium text-gray-11">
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
              <span className="row-start-2 flex items-center justify-end gap-1.5 text-right text-sm sm:row-auto sm:justify-start sm:text-left">
                {cancelledAt ? null : paid ? (
                  <span className="inline-flex items-center gap-1.5 font-medium text-green-11">
                    <CheckCircleIcon className="size-[18px] shrink-0" />
                    {labels.received}
                  </span>
                ) : payment === "collection" ? (
                  <>
                    <TruckIcon className="size-[18px] shrink-0 text-gray-11" />{" "}
                    {t.collect}
                  </>
                ) : (
                  <>
                    <ClockIcon className="size-[18px] shrink-0 text-yellow-11" />{" "}
                    {t.waiting}
                  </>
                )}
              </span>
              <span className="text-right font-semibold tabular-nums">
                {money(total!, locale)}
              </span>
              <ChevronRightIcon className="col-start-3 row-span-2 row-start-1 size-4 text-gray-10 group-hover:text-blue-11 sm:col-auto sm:row-auto" />
            </Link>
          </li>
        ),
      )}
    </ol>
  );
}

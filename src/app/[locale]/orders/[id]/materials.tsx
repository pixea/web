import { getTranslations } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import type { AcceptedOrder } from "@/shop/orders";
import Usage from "./usage";

/** Usage is written off on its own. Staff open this only to correct it. */
export default async function Materials({
  order,
  locale,
}: {
  order: AcceptedOrder;
  locale: Locales;
}) {
  const t = await getTranslations("Materials");
  const { lines } = order.snapshot;
  const rows = lines.map((line) => {
    const find = (records: AcceptedOrder["materialActuals"]) =>
      records?.find((record) => record.itemId === line.item.id);
    return {
      line,
      estimate: find(order.materialEstimates),
      actual: find(order.materialActuals),
    };
  });
  const known = rows.flatMap(
    ({ actual, estimate }) => actual ?? estimate ?? [],
  );
  const written = rows.every(({ actual }) => actual);
  const missing = rows.some(({ actual, estimate }) => !actual && !estimate);
  const pending = rows.some(({ actual, estimate }) => !actual && estimate);
  return (
    <details
      id="materials"
      data-tone="quiet"
      className="card mb-6 !block !py-2"
    >
      <summary className="cursor-pointer py-3 marker:text-blue-11 hover:text-blue-11">
        <h2 className="inline text-lg font-semibold">{t("summary")}</h2>
        {known.length > 0 && (
          <span className="ml-2 tabular-nums text-gray-11">
            {!written && t("estimate") + " "}
            {money(
              known.reduce((sum, record) => sum + record.cents, 0),
              locale,
            )}
          </span>
        )}
      </summary>
      <div className="space-y-4 pb-4">
        <div className="max-w-prose space-y-1 text-[0.9375rem] text-gray-11">
          {written && <p>{t("written")}</p>}
          {pending && !order.cancelledAt && <p>{t("auto")}</p>}
          {missing && <p>{t("norules")}</p>}
        </div>
        {lines.length > 1 && (
          <p className="text-sm text-gray-11">{t("split")}</p>
        )}
        {rows.map(({ line, estimate, actual }, i) => {
          const { item, name, options, quantity, perPhoto } = line;
          return (
            <details
              key={item.id}
              open={lines.length === 1}
              className="border-t border-gray-6"
            >
              <summary className="cursor-pointer py-3 marker:text-blue-11 hover:text-blue-11">
                <span className="font-medium">
                  {i + 1}. {name[locale]}
                </span>
                <span className="mt-1 block break-words text-sm text-gray-11">
                  {[
                    item.size.dimensions.join(" × ") + " mm",
                    ...options[locale],
                    t(perPhoto ? "copies" : "sets") + " · " + quantity,
                  ].join(" · ")}
                </span>
                {(actual ?? estimate) && (
                  <span className="mt-1 block text-sm">
                    {[
                      actual && t("actual") + " " + money(actual.cents, locale),
                      estimate &&
                        t("estimate") + " " + money(estimate.cents, locale),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                )}
              </summary>
              {!estimate && !actual && (
                <Link
                  prefetch={false}
                  className="text-link"
                  href={{
                    pathname: "/products/[id]",
                    params: { id: item.productId },
                  }}
                >
                  {t("setrules")}
                </Link>
              )}
              <Usage
                key={JSON.stringify(actual)}
                orderId={order.id}
                itemId={item.id}
                estimate={estimate}
                actual={actual}
              />
            </details>
          );
        })}
      </div>
    </details>
  );
}

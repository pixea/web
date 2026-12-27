import { Heading } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import type { AcceptedOrder } from "@/shop/orders";
import type { MaterialRecord } from "@/shop/materials";
import Usage from "./usage";

export default async function Materials({
  order,
  locale,
}: {
  order: AcceptedOrder;
  locale: Locales;
}) {
  const t = await getTranslations("Materials");
  const { lines } = order.snapshot;
  function total(rows: MaterialRecord[] | null) {
    if (!rows?.length)
      return <span className="text-yellow-12">{t("missing")}</span>;
    return (
      <>
        {money(
          rows.reduce((sum, row) => sum + row.cents, 0),
          locale,
        )}
        {lines.length !== rows.length && (
          <span className="block text-sm font-medium text-yellow-12">
            {t("partial", { count: rows.length, total: lines.length })}
          </span>
        )}
      </>
    );
  }
  return (
    <section
      id="materials"
      className="mb-6 space-y-4 border-t border-gray-6 pt-6"
    >
      <Heading as="h2" size="5">
        {t("tab")}
      </Heading>
      <dl className="grid grid-cols-2 gap-3 rounded-3 bg-gray-2 p-4 [overflow-wrap:anywhere]">
        <div>
          <dt className="text-sm text-gray-11">{t("estimate")}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {total(order.materialEstimates)}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-gray-11">{t("actual")}</dt>
          <dd className="mt-1 text-lg font-semibold tabular-nums">
            {total(order.materialActuals)}
          </dd>
        </div>
      </dl>
      {order.materialEstimates === null && (
        <p className="text-sm text-gray-11">{t("legacy")}</p>
      )}
      {lines.length > 1 && <p className="text-sm text-gray-11">{t("split")}</p>}
      {lines.map(({ item, name, options, quantity, perPhoto }, i) => {
        const estimate = order.materialEstimates?.find(
          (r) => r.itemId === item.id,
        );
        const actual = order.materialActuals?.find((r) => r.itemId === item.id);
        return (
          <details key={item.id} className="border-t border-gray-6">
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
              <span className="mt-1 block text-sm">
                {t("estimate")}{" "}
                {estimate ? money(estimate.cents, locale) : t("missing")} ·{" "}
                {t("actual")}{" "}
                {actual ? (
                  money(actual.cents, locale)
                ) : (
                  <span className="text-yellow-11">{t("missing")}</span>
                )}
              </span>
            </summary>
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
    </section>
  );
}

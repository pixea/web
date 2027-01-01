"use client";

import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { TextField } from "@radix-ui/themes";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { comparePrices } from "./compare";

export default function Calculator() {
  const locale = useLocale() as Locales;
  const t = useTranslations("Comparison");
  const [fields, setFields] = useState({
    price: "",
    cost: "",
    reduction: "",
    gallery: "",
  });
  const cents = (value: string) =>
    /^\d+([.,]\d{1,2})?$/.test(value)
      ? Math.round(Number(value.replace(",", ".")) * 100)
      : NaN;
  const result = comparePrices(
    cents(fields.price),
    fields.cost ? cents(fields.cost) : null,
    Number(fields.reduction),
    Number(fields.gallery),
  );
  return (
    <details data-tone="quiet" className="card group my-5 !block">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-xl font-bold hover:text-[var(--link)]">
        {t("title")}{" "}
        <ChevronDownIcon className="size-5 group-open:rotate-180" />
      </summary>
      <p className="my-3 text-sm text-gray-11">{t("scope")}</p>
      <div className="grid gap-3 xs:grid-cols-2">
        {(["price", "cost", "reduction", "gallery"] as const).map((key) => {
          const percent = key === "reduction" || key === "gallery";
          return (
            <label
              key={key}
              className="grid min-w-0 gap-1.5 text-sm font-medium"
            >
              {t(key)}
              <TextField.Root
                size="3"
                type="number"
                step={percent ? 1 : 0.01}
                min={key === "price" ? 0.01 : 0}
                max={key === "gallery" ? 99 : percent ? 100 : undefined}
                value={fields[key]}
                onChange={(event) =>
                  setFields({ ...fields, [key]: event.target.value })
                }
              />
            </label>
          );
        })}
      </div>
      <div
        className="mt-5 rounded-xl bg-[var(--page)] p-3 text-sm"
        aria-live="polite"
      >
        {result ? (
          <table className="w-full text-right tabular-nums">
            <thead className="text-gray-11">
              <tr>
                <th className="text-left">{t("method")}</th>
                <th className="px-2">{t("customer")}</th>
                <th>{t("eligible")}</th>
              </tr>
            </thead>
            <tbody>
              {(["amount", "rate"] as const).map((key) => {
                const row = result[key];
                return (
                  <tr key={key} className="border-t border-gray-6">
                    <th scope="row" className="py-3 text-left font-medium">
                      {t(key)}
                    </th>
                    {row ? (
                      <>
                        <td className="whitespace-nowrap px-2">
                          {money(row.customer, locale)}
                        </td>
                        <td className="whitespace-nowrap">
                          {money(row.gallery, locale)}
                        </td>
                      </>
                    ) : (
                      <td colSpan={2}>{t("noRate")}</td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p>{t("missing")}</p>
        )}
      </div>
    </details>
  );
}

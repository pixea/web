"use client";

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
    <details className="my-6 border-t border-gray-6 pt-4">
      <summary className="cursor-pointer font-semibold">{t("title")}</summary>
      <p className="my-3 text-sm text-gray-11">{t("scope")}</p>
      <div className="grid gap-3 sm:grid-cols-2">
        {(["price", "cost", "reduction", "gallery"] as const).map((key) => {
          const percent = key === "reduction" || key === "gallery";
          return (
            <label key={key} className="grid gap-1 font-medium">
              {t(key)}
              <TextField.Root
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
      <div className="mt-4 text-sm" aria-live="polite">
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
                    <th scope="row" className="py-2 text-left font-medium">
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

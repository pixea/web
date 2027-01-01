"use client";

import { useLocale } from "next-intl";
import { useState } from "react";
import { MarginLevel } from "@/components/margin-level";
import { Action, Card } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import type { Preferences } from "@/shop/settings/preferences";

type Product = {
  id: string;
  label: string;
  revenue: number;
  actual: number;
};

/** What the margin would have been with another price. */
export default function Trial({
  products,
  limits,
}: {
  products: Product[];
  limits: Preferences["margin"];
}) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const [id, setId] = useState(products[0].id);
  const [percent, setPercent] = useState(5);
  const product = products.find((item) => item.id === id) ?? products[0];
  const revenue = Math.round(product.revenue * (1 + percent / 100));
  // The price change that gets this product to a good margin.
  const needed =
    limits.good < 100
      ? Math.ceil(
          (product.actual / (1 - limits.good / 100) / product.revenue - 1) *
            100,
        )
      : 0;
  return (
    <Card title={sk ? "Vyskúšať inú cenu" : "Try another price"}>
      <label className="grid gap-1.5 text-sm font-medium">
        {sk ? "Čo vyskúšať" : "What to try"}
        <select
          className="input font-normal"
          value={product.id}
          onChange={({ target }) => setId(target.value)}
        >
          {products.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="grid gap-1.5 text-sm font-medium">
        {sk ? "Zmena ceny v %" : "Price change in %"}
        <span className="grid grid-cols-[1fr_5.5rem] items-center gap-3">
          <input
            type="range"
            min={-30}
            max={50}
            aria-label={sk ? "Zmena ceny, posuvník" : "Price change, slider"}
            className="h-11 w-full accent-[var(--action)]"
            value={Math.min(50, Math.max(-30, percent))}
            onChange={({ target }) => setPercent(Number(target.value))}
          />
          <input
            type="number"
            min={-90}
            max={500}
            className="input font-normal"
            value={percent}
            onChange={({ target }) =>
              setPercent(
                Math.min(500, Math.max(-90, Math.round(Number(target.value)))),
              )
            }
          />
        </span>
      </label>
      <dl
        aria-live="polite"
        className="grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-2 tabular-nums"
      >
        <dt>{sk ? "Marža teraz" : "Margin now"}</dt>
        <dd className="text-right">
          <MarginLevel
            ratio={(product.revenue - product.actual) / product.revenue}
            limits={limits}
          />
        </dd>
        <dt>{sk ? "Marža s novou cenou" : "Margin with the new price"}</dt>
        <dd className="text-right">
          <MarginLevel
            ratio={(revenue - product.actual) / revenue}
            limits={limits}
          />
        </dd>
        <dt>{sk ? "Rozdiel v tržbách" : "Difference in sales"}</dt>
        <dd className="text-right font-semibold">
          {(revenue > product.revenue ? "+" : "") +
            money(revenue - product.revenue, locale)}
        </dd>
      </dl>
      <p className="text-[0.9375rem]">
        {needed > 0
          ? sk
            ? `Dobrú maržu by dosiahol s cenou vyššou o ${needed} %.`
            : `A price ${needed}% higher would reach a good margin.`
          : sk
            ? "Dobrú maržu má už teraz."
            : "It already has a good margin."}{" "}
        <span className="text-[var(--muted)]">
          {sk
            ? "Počítame s rovnakým počtom predaných kusov."
            : "This assumes the same number sold."}
        </span>
      </p>
      <div className="flex justify-end">
        <Action asChild>
          <Link
            prefetch={false}
            href={{
              pathname: "/products/[id]",
              params: { id: product.id },
              query: { tab: "sizes" },
            }}
          >
            {sk ? "Otvoriť ceny produktu" : "Open product prices"}
          </Link>
        </Action>
      </div>
    </Card>
  );
}

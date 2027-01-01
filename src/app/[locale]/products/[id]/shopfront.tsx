"use client";

import { useLocale } from "next-intl";
import Image from "next/image";
import { useState } from "react";
import { Card } from "@/components/workspace-ui";
import type { Product } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import type { Sales } from "@/shop/products/order";
import { unitPrice } from "@/shop/products/prices";

const centimetres = (size: number[]) =>
  size.map((mm) => mm / 10).join(" × ") + " cm";

/** The product the way a customer gets it, with the unsaved changes. */
export default function Shopfront({
  product,
  image,
}: {
  product: Product;
  image?: string;
}) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const sizes = product.size.options;
  const [picked, setPicked] = useState<number>();
  const size =
    picked !== undefined && picked < sizes.length
      ? picked
      : Math.max(
          0,
          sizes.findIndex((option) => option.common),
        );
  const { cents } = unitPrice(product, size);
  return (
    <Card title={sk ? "Takto to vidí zákazník" : "What customers see"}>
      {image && (
        <Image
          src={"/products/" + image}
          alt=""
          width={400}
          height={267}
          className="aspect-[3/2] w-full rounded-xl object-cover"
        />
      )}
      <div>
        <strong className="text-lg">{product.name[locale]}</strong>
        {product.description[locale] && (
          <p className="text-[var(--muted)]">{product.description[locale]}</p>
        )}
      </div>
      <select
        className="input"
        aria-label={sk ? "Čo ukázať v náhľade" : "What to preview"}
        value={size}
        onChange={({ target }) => setPicked(Number(target.value))}
      >
        {sizes.map(({ dimensions }, i) => (
          <option key={i} value={i}>
            {centimetres(dimensions)}
          </option>
        ))}
      </select>
      <p className="text-2xl font-bold tabular-nums">
        {cents === undefined
          ? sk
            ? "Cena chýba"
            : "No price"
          : money(cents, locale)}
        {cents !== undefined && (
          <span className="ml-2 text-base font-normal text-[var(--muted)]">
            {sk ? "za kus" : "per piece"}
          </span>
        )}
      </p>
    </Card>
  );
}

export function SalesCard({ sales }: { sales?: Sales }) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  return (
    <Card
      tone="quiet"
      title={sk ? "Predaj za 30 dní" : "Sales in the last 30 days"}
    >
      {sales ? (
        <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 tabular-nums [&>dd]:text-right [&>dd]:font-semibold">
          <dt>{sk ? "Predané" : "Sold"}</dt>
          <dd>
            {sales.pieces.toLocaleString(locale)}
            {sk ? " ks" : ""}
          </dd>
          <dt>{sk ? "Tržby" : "Income"}</dt>
          <dd>{money(sales.cents, locale)}</dd>
          <dt>{sk ? "Najviac sa predáva" : "Sells most"}</dt>
          <dd>{centimetres(sales.size)}</dd>
        </dl>
      ) : (
        <p>{sk ? "Zatiaľ sa nič nepredalo." : "Nothing sold."}</p>
      )}
    </Card>
  );
}

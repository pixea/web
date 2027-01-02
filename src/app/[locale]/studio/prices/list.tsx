"use client";

import { useLocale } from "next-intl";
import Image from "next/image";
import { useState, useSyncExternalStore } from "react";
import { useToast } from "@/components/toast/toast";
import { Action, Card, Status } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";

type Product = {
  id: string;
  name: string;
  image: string | null;
  percent: number;
  sizes: { label: string; usual: number; own: number }[];
};

const event = "studio-prices";

/** What a photographer charges is their business, so it never leaves this
 *  browser. */
function useOwnPrices(owner: string) {
  const slot = "studio-prices-" + owner;
  const raw = useSyncExternalStore(
    (change) => {
      window.addEventListener(event, change);
      window.addEventListener("storage", change);
      return () => {
        window.removeEventListener(event, change);
        window.removeEventListener("storage", change);
      };
    },
    () => {
      try {
        return localStorage.getItem(slot) ?? "{}";
      } catch {
        return "{}";
      }
    },
    () => "{}",
  );
  let prices: Record<string, string> = {};
  try {
    prices = JSON.parse(raw);
  } catch {}
  return [
    prices,
    (key: string, value: string) => {
      try {
        localStorage.setItem(slot, JSON.stringify({ ...prices, [key]: value }));
        window.dispatchEvent(new Event(event));
      } catch {}
    },
  ] as const;
}

const cents = (value: string | undefined) => {
  const number = Number((value ?? "").replace(",", "."));
  return value && number > 0 ? Math.round(number * 100) : undefined;
};

export default function PriceList({
  owner,
  products,
}: {
  owner: string;
  products: Product[];
}) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const { show } = useToast();
  const [prices, save] = useOwnPrices(owner);
  const [counts, setCounts] = useState<Record<string, string>>({});
  const lines = products.flatMap((product) =>
    product.sizes.map((size) => {
      const key = product.id + "|" + size.label;
      return {
        ...size,
        key,
        product,
        sell: cents(prices[key]),
        count: Math.max(0, Math.floor(Number(counts[key]) || 0)),
      };
    }),
  );
  const offer = lines.filter(({ count }) => count > 0);
  const pay = offer.reduce((sum, { own, count }) => sum + own * count, 0);
  const priced = offer.every(({ sell }) => sell !== undefined);
  const earn = offer.reduce(
    (sum, { sell, count }) => sum + (sell ?? 0) * count,
    0,
  );
  async function copy() {
    const text = [
      ...offer.map(
        ({ product, label, count, sell }) =>
          `${count} × ${product.name} ${label}: ${money(sell! * count, locale)}`,
      ),
      (sk ? "Spolu: " : "Total: ") + money(earn, locale),
    ].join("\n");
    const done = await navigator.clipboard.writeText(text).then(
      () => true,
      () => false,
    );
    show(
      done
        ? {
            type: "success",
            message: sk ? "Ponuka je skopírovaná" : "Offer copied",
          }
        : {
            type: "error",
            message: sk ? "Nepodarilo sa skopírovať." : "Could not copy.",
          },
    );
  }
  const cell = "input !min-h-10 w-full text-right font-normal tabular-nums";
  return (
    <div className="my-5 grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="grid min-w-0 gap-5">
        {products.map((product) => (
          <section key={product.id} className="card">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              {product.image && (
                <Image
                  src={product.image}
                  alt=""
                  width={96}
                  height={72}
                  className="aspect-[4/3] w-20 rounded-lg object-cover"
                />
              )}
              <h2 className="min-w-0 flex-1 basis-32">{product.name}</h2>
              {product.percent > 0 && (
                <Status tone="ok">
                  {(sk ? "Vaša zľava " : "Your discount ") +
                    product.percent +
                    " %"}
                </Status>
              )}
            </div>
            <table className="w-full table-fixed text-[0.9375rem] tabular-nums">
              <thead className="text-sm text-[var(--muted)]">
                <tr className="[&>th]:px-1 [&>th]:py-2 [&>th]:text-right [&>th]:font-medium first:[&>th]:text-left">
                  <th className="w-[28%]">{sk ? "Rozmer" : "Size"}</th>
                  <th>{sk ? "Platíte" : "You pay"}</th>
                  <th>{sk ? "Predáte za" : "You sell for"}</th>
                  <th className="max-sm:hidden">
                    {sk ? "Zostane vám" : "You keep"}
                  </th>
                  <th className="w-[16%]">{sk ? "Kusy" : "Count"}</th>
                </tr>
              </thead>
              <tbody>
                {lines
                  .filter((line) => line.product === product)
                  .map((line) => (
                    <tr
                      key={line.key}
                      className="border-t border-[var(--line)] [&>td]:px-1 [&>td]:py-2 [&>td]:text-right first:[&>td]:text-left"
                    >
                      <td>{line.label}</td>
                      <td>
                        {line.own !== line.usual && (
                          <s className="mr-1.5 text-sm text-[var(--muted)] max-sm:block">
                            {money(line.usual, locale)}
                          </s>
                        )}
                        <strong>{money(line.own, locale)}</strong>
                      </td>
                      <td>
                        <input
                          className={cell}
                          inputMode="decimal"
                          aria-label={`${sk ? "Predáte za" : "You sell for"}, ${product.name} ${line.label}`}
                          value={prices[line.key] ?? ""}
                          onChange={({ target }) =>
                            save(line.key, target.value)
                          }
                        />
                      </td>
                      <td
                        className={
                          "max-sm:hidden " +
                          (line.sell !== undefined && line.sell < line.own
                            ? "font-semibold text-[var(--danger)]"
                            : "")
                        }
                      >
                        {line.sell === undefined
                          ? "—"
                          : money(line.sell - line.own, locale)}
                      </td>
                      <td>
                        <input
                          className={cell}
                          inputMode="numeric"
                          aria-label={`${sk ? "Kusy" : "Count"}, ${product.name} ${line.label}`}
                          value={counts[line.key] ?? ""}
                          onChange={({ target }) =>
                            setCounts({ ...counts, [line.key]: target.value })
                          }
                        />
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </section>
        ))}
        <p className="text-sm text-[var(--muted)]">
          {sk
            ? "Predajné ceny vidíte iba vy a ostávajú v tomto prehliadači. Pixea ich nepoužíva."
            : "Only you can see your selling prices, and they stay in this browser. Pixea doesn’t use them."}
        </p>
      </div>
      <Card
        tone="task"
        className="lg:sticky lg:top-5"
        title={sk ? "Kalkulačka ponuky" : "Offer calculator"}
      >
        {offer.length ? (
          <>
            <ul className="text-[0.9375rem]">
              {offer.map(({ key, count, product, label }) => (
                <li key={key}>
                  {count} × {product.name} {label}
                </li>
              ))}
            </ul>
            <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1.5 border-t border-[var(--line)] pt-3 tabular-nums [&>dd]:text-right [&>dd]:font-semibold">
              <dt>{sk ? "Zaplatíte" : "You pay"}</dt>
              <dd>{money(pay, locale)}</dd>
              {priced && (
                <>
                  <dt>{sk ? "Predáte za" : "You sell for"}</dt>
                  <dd>{money(earn, locale)}</dd>
                  <dt>{sk ? "Zostane vám" : "You keep"}</dt>
                  <dd className={earn < pay ? "text-[var(--danger)]" : ""}>
                    {money(earn - pay, locale)}
                  </dd>
                </>
              )}
            </dl>
            <p className="text-sm text-[var(--muted)]">
              {sk ? "Bez doručenia." : "Without delivery."}
            </p>
            {priced ? (
              <div className="flex justify-end">
                <Action kind="main" type="button" onClick={copy}>
                  {sk ? "Kopírovať ponuku" : "Copy offer"}
                </Action>
              </div>
            ) : (
              <p>
                {sk
                  ? "Doplňte, za koľko predávate."
                  : "Fill in what you sell for."}
              </p>
            )}
          </>
        ) : (
          <p>
            {sk
              ? "Zadajte počty kusov a uvidíte, koľko zaplatíte a koľko vám zostane."
              : "Enter how many pieces to see what you pay and keep."}
          </p>
        )}
        <p className="border-t border-[var(--line)] pt-3 text-[0.9375rem]">
          {sk
            ? "Potrebujete iný rozmer alebo väčší počet? "
            : "Need another size or a larger quantity? "}
          <Link className="text-link" href="/contact">
            {sk ? "Napíšte nám" : "Write to us"}
          </Link>
        </p>
      </Card>
    </div>
  );
}

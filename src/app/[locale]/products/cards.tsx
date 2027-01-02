"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";
import { Switch } from "@radix-ui/themes";
import { useLocale } from "next-intl";
import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { MarginLevel } from "@/components/margin-level";
import { useReorder } from "@/components/reorder";
import { useToast } from "@/components/toast/toast";
import { Action, Card } from "@/components/workspace-ui";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import type { Gap } from "@/shop/products/prices";
import type { Preferences } from "@/shop/settings/preferences";
import { plural } from "@/utils/plural";
import { arrangeProducts, showProduct } from "./actions";
import { gapNames } from "./gaps";

type Row = {
  id: string;
  updated: string;
  name: string;
  image: string | null;
  visible: boolean;
  sizes: number;
  from?: number;
  several: boolean;
  sold: number;
  /** Unfinished carts it waits in. */
  carts: number;
  margin?: number;
  gaps: Gap[];
};

export default function ProductCards({
  products,
  limits,
}: {
  products: Row[];
  limits: Preferences["margin"];
}) {
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const { show } = useToast();
  const [rows, setRows] = useState(products);
  const [pending, start] = useTransition();
  const order = useRef(rows);
  const { row, handle } = useReorder(
    rows,
    (next) => {
      order.current = next;
      setRows(next);
    },
    () =>
      start(async () => {
        const saved = await arrangeProducts(
          order.current.map(({ id }) => id),
        ).catch(() => false);
        show(
          saved
            ? {
                type: "success",
                message: sk ? "Poradie je uložené" : "Order saved",
              }
            : {
                type: "error",
                message: sk
                  ? "Poradie sa neuložilo. Obnovte stránku."
                  : "The order wasn’t saved. Reload the page.",
              },
        );
      }),
  );
  const names = gapNames(sk);
  const turn = (product: Row, visible: boolean) =>
    start(async () => {
      const result = await showProduct(
        product.id,
        product.updated,
        visible,
      ).catch(() => "retry" as const);
      if (Array.isArray(result))
        return show({
          type: "error",
          message:
            (sk ? "Najprv doplňte: " : "Fill in first: ") +
            result.map((gap) => names[gap]).join(", "),
        });
      if (result !== "saved")
        show({
          type: "error",
          message: sk
            ? "Produkt medzitým niekto zmenil. Obnovte stránku."
            : "Somebody has changed the product. Reload the page.",
        });
    });
  const incomplete = rows.filter(({ gaps }) => gaps.length);

  if (!rows.length)
    return (
      <p className="my-8 text-[var(--muted)]">
        {sk ? "Zatiaľ tu nie je žiadny produkt." : "No products yet."}
      </p>
    );
  return (
    <div className="my-5 grid gap-5" aria-busy={pending}>
      <ul className="grid gap-4 xs:grid-cols-2 xl:grid-cols-3">
        {rows.map((product, i) => {
          const facts: [string, React.ReactNode][] = [
            [
              sk ? "Rozmery" : "Sizes",
              sk
                ? plural(product.sizes, "rozmer", "rozmery", "rozmerov")
                : plural(product.sizes, "size", "sizes"),
            ],
            [
              sk ? "Cena za kus" : "Price per piece",
              product.from === undefined
                ? sk
                  ? "chýba"
                  : "missing"
                : (product.several ? (sk ? "od " : "from ") : "") +
                  money(product.from, locale),
            ],
            [
              sk ? "Predané za 30 dní" : "Sold in 30 days",
              product.sold.toLocaleString(locale) + (sk ? " ks" : ""),
            ],
            [
              sk ? "V nedokončených košíkoch" : "In unfinished carts",
              product.carts.toLocaleString(locale),
            ],
            [
              sk ? "Marža" : "Margin",
              product.margin === undefined ? (
                sk ? (
                  "chýba náklad"
                ) : (
                  "cost missing"
                )
              ) : (
                <MarginLevel key="m" ratio={product.margin} limits={limits} />
              ),
            ],
          ];
          return (
            <li
              key={product.id}
              {...row(i)}
              data-product={product.id}
              className="card grid-rows-[auto_auto_auto_1fr_auto] data-[held]:opacity-60"
            >
              <div className="relative overflow-hidden rounded-xl bg-[var(--surface)]">
                {product.image ? (
                  <Image
                    src={product.image}
                    alt=""
                    width={480}
                    height={270}
                    draggable={false}
                    className="aspect-[16/9] w-full object-cover"
                  />
                ) : (
                  <div className="grid aspect-[16/9] place-items-center text-[var(--muted)]">
                    <PhotoIcon aria-hidden className="size-8" />
                  </div>
                )}
                <div className="absolute left-2 top-2 rounded-xl bg-[var(--page)]">
                  {handle(i, product.name)}
                </div>
              </div>
              <h2>{product.name}</h2>
              <label
                data-tone={product.visible ? undefined : "quiet"}
                className="flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-xl bg-[var(--surface)] px-3 font-medium"
              >
                {product.visible
                  ? sk
                    ? "Zákazníci ho vidia"
                    : "Customers see it"
                  : sk
                    ? "Skrytý pred zákazníkmi"
                    : "Hidden from customers"}
                <Switch
                  size="3"
                  color="green"
                  checked={product.visible}
                  disabled={pending}
                  onCheckedChange={(next) => turn(product, next)}
                />
              </label>
              <dl className="grid content-start">
                {facts.map(([label, value]) => (
                  <div
                    key={label}
                    className="flex min-h-10 items-center justify-between gap-3 border-t border-[var(--line)] py-1 first:border-t-0"
                  >
                    <dt className="text-[var(--muted)]">{label}</dt>
                    <dd className="text-right font-semibold tabular-nums">
                      {value}
                    </dd>
                  </div>
                ))}
              </dl>
              <Action asChild>
                <Link
                  prefetch={false}
                  className="!w-full"
                  href={{
                    pathname: "/products/[id]",
                    params: { id: product.id },
                  }}
                >
                  {sk ? "Upraviť" : "Edit"}
                  <span className="sr-only"> {product.name}</span>
                </Link>
              </Action>
            </li>
          );
        })}
      </ul>
      {incomplete.length > 0 && (
        <Card
          tone="task"
          title={sk ? "Doplňte chýbajúce údaje" : "Fill in what’s missing"}
        >
          <ul>
            {incomplete.map(({ id, name, gaps }) => (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-3"
              >
                <div className="min-w-0 flex-1 basis-52">
                  <strong className="font-semibold">{name}</strong>
                  <span className="block text-[0.9375rem]">
                    {(sk ? "Chýba " : "Missing ") +
                      gaps.map((gap) => names[gap]).join(", ")}
                  </span>
                </div>
                <Action asChild>
                  <Link
                    prefetch={false}
                    href={{
                      pathname: "/products/[id]",
                      params: { id },
                      query: { tab: gapTab[gaps[0]] },
                    }}
                  >
                    {sk ? "Doplniť" : "Fill in"}
                    <span className="sr-only"> {name}</span>
                  </Link>
                </Action>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </div>
  );
}

const gapTab: Record<Gap, string> = {
  price: "sizes",
  names: "basics",
  text: "basics",
  image: "basics",
  cost: "materials",
};

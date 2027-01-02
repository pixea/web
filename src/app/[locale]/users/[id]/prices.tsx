"use client";
import { Action } from "@/components/workspace-ui";
import { FieldLabel } from "@/components/field-label";
import { useActionState, useState } from "react";
import { useToastAfter } from "@/components/toast/toast";
import { useLocale, useTranslations } from "next-intl";
import { TextField } from "@radix-ui/themes";
import type { Product } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { money, percentage } from "@/shop/copy";
import { MarginLevel } from "@/components/margin-level";
import type { Preferences } from "@/shop/settings/preferences";
import { priceExample, type CustomerPrice } from "@/shop/customer-prices";
import { saveCustomerPrice } from "@/shop/save-price";

const select = "input font-normal";

export default function Prices({
  user,
  products,
  prices,
  verified,
  limits,
}: {
  user: string;
  products: Product[];
  prices: CustomerPrice[];
  verified: boolean;
  limits: Preferences["margin"];
}) {
  const locale = useLocale() as Locales;
  const t = useTranslations("CustomerPrice");
  const [id, setId] = useState(prices[0]?.productId ?? products[0]?.id);
  const product = products.find((p) => p.id === id) ?? products[0];
  const price = prices.find((p) => p.productId === id);
  if (!product && verified) return null;
  return (
    <section
      id="prices"
      className="card !gap-4 text-sm font-medium [&_input]:font-normal"
    >
      <h2>{t("title")}</h2>
      {!verified && (
        <p className="font-normal text-gray-11">{t("verification")}</p>
      )}
      {prices.length > 0 && (
        <ul className="font-normal">
          {prices.map((rate) => {
            const item = products.find((p) => p.id === rate.productId);
            if (!item) return null;
            const size = Math.max(
              0,
              item.size.options.findIndex((s) => s.common),
            );
            const example = priceExample(
              item,
              size,
              startOptions(item),
              Math.max(1, item.files.min ?? 1),
              rate.percent,
            );
            return (
              <li
                key={rate.productId}
                className="flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-[var(--line)] py-3 text-[0.9375rem]"
              >
                <div className="min-w-0 flex-1 basis-40">
                  <strong className="font-semibold">{item.name[locale]}</strong>
                  <span className="block text-sm text-[var(--muted)]">
                    {item.size.options[size]?.dimensions
                      .map((mm) => mm / 10)
                      .join(" × ")}{" "}
                    cm
                  </span>
                </div>
                <span className="tabular-nums">
                  −{percentage(rate.percent, locale)}
                </span>
                {example?.net !== undefined && (
                  <span className="tabular-nums">
                    <s className="text-sm text-[var(--muted)]">
                      {money(example.gross!, locale)}
                    </s>{" "}
                    <strong>{money(example.net, locale)}</strong>
                  </span>
                )}
                {!!example?.net && example.cost !== undefined && (
                  <MarginLevel
                    ratio={(example.net - example.cost) / example.net}
                    limits={limits}
                  />
                )}
                <Action
                  type="button"
                  aria-pressed={rate.productId === product?.id}
                  onClick={() => setId(rate.productId)}
                >
                  {t("change")}
                </Action>
              </li>
            );
          })}
        </ul>
      )}
      {product && (
        <>
          <label className="grid gap-1.5">
            {t("product")}
            <select
              className={select}
              value={product.id}
              onChange={(event) => setId(event.target.value)}
            >
              {products.map((item) => {
                const percent = prices.find(
                  (p) => p.productId === item.id,
                )?.percent;
                return (
                  <option value={item.id} key={item.id}>
                    {item.name[locale]}
                    {percent ? " · −" + percentage(percent, locale) : ""}
                  </option>
                );
              })}
            </select>
          </label>
          <PriceForm
            key={product.id + ":" + price?.revision}
            user={user}
            product={product}
            price={price}
            verified={verified}
          />
        </>
      )}
    </section>
  );
}

const startOptions = (product: Product) =>
  product.configuration.map(
    (field) =>
      field.default ||
      (field.type === "radio-card" && field.required
        ? field.options[0]?.id
        : "") ||
      "",
  );

function PriceForm({
  user,
  product,
  price,
  verified,
}: {
  user: string;
  product: Product;
  price?: CustomerPrice;
  verified: boolean;
}) {
  const locale = useLocale() as Locales;
  const t = useTranslations("CustomerPrice");
  const [state, action, pending] = useActionState(
    saveCustomerPrice.bind(null, user, product.id, price?.revision ?? null),
    null,
  );
  const perPhoto = product.files.piecePerFile !== false;
  const minimum = perPhoto ? Math.max(1, product.files.min ?? 1) : 1;
  const [quantity, setQuantity] = useState(String(minimum));
  const [rate, setRate] = useState(String(price?.percent ?? ""));
  const [size, setSize] = useState(
    Math.max(
      0,
      product.size.options.findIndex((s) => s.common),
    ),
  );
  const [options, setOptions] = useState(startOptions(product));
  const example = priceExample(
    product,
    size,
    options,
    Number(quantity),
    Number(rate),
  );
  const low =
    example?.net !== undefined &&
    example.cost !== undefined &&
    example.net < example.cost;
  const unchanged = price?.percent === Number(rate);
  useToastAfter(pending, () => {
    if (!state || state === "saved") return null;
    return { type: "error", message: t(state) };
  });
  return (
    <form className="space-y-4" action={action}>
      <label className="grid gap-1.5">
        <FieldLabel required>{t("discount")}</FieldLabel>
        <TextField.Root
          size="3"
          type="number"
          min={1}
          max={99}
          step={1}
          value={rate}
          onChange={(event) => setRate(event.target.value)}
          name="percent"
          required
        >
          <TextField.Slot side="right">%</TextField.Slot>
        </TextField.Root>
      </label>
      <p className="text-sm font-normal text-gray-11">{t("scope")}</p>
      <div className="space-y-4 rounded-xl bg-[var(--surface)] p-4">
        <h3 className="text-base font-semibold">{t("example")}</h3>
        <div className="grid gap-3 xs:grid-cols-2">
          <label className="grid min-w-0 gap-1.5">
            {t("size")}
            <select
              className={select}
              value={size}
              onChange={(e) => setSize(Number(e.target.value))}
            >
              {product.size.options.map(({ dimensions }, i) => (
                <option key={i} value={i}>
                  {dimensions.join(" × ")} mm
                </option>
              ))}
            </select>
          </label>
          {product.configuration.map(
            (field, i) =>
              field.type === "radio-card" && (
                <label key={field.id} className="grid min-w-0 gap-1.5">
                  <FieldLabel required={!!field.required}>
                    {field.name[locale]}
                  </FieldLabel>
                  <select
                    className={select}
                    value={options[i]}
                    onChange={(e) =>
                      setOptions(options.with(i, e.target.value))
                    }
                  >
                    {!field.required && <option value="">{t("none")}</option>}
                    {field.options.map((choice) => (
                      <option key={choice.id} value={choice.id}>
                        {choice.name[locale]}
                      </option>
                    ))}
                  </select>
                </label>
              ),
          )}
          <label className="grid min-w-0 gap-1.5">
            {t(perPhoto ? "prints" : "sets")}
            <TextField.Root
              size="3"
              type="number"
              min={minimum}
              max={999}
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
        </div>
        <dl
          aria-live="polite"
          className="space-y-2 border-t border-gray-6 pt-3 tabular-nums"
        >
          {(["gross", "cost", "net"] as const).map((key) => {
            const amount = example?.[key];
            return (
              <div
                key={key}
                className={
                  "flex items-baseline justify-between gap-3 " +
                  (key === "net" ? "text-base font-semibold" : "font-normal")
                }
              >
                <dt>{t(key)}</dt>
                <dd>
                  {amount === undefined
                    ? key === "cost"
                      ? t("unknown")
                      : "—"
                    : money(amount, locale)}
                </dd>
              </div>
            );
          })}
        </dl>
        {low && (
          <p role="status" className="text-[var(--danger)]">
            {t("low")}
          </p>
        )}
        <p className="font-normal text-gray-11">{t("only")}</p>
      </div>
      <div className="flex flex-row-reverse flex-wrap gap-3">
        <Action
          kind="main"
          disabled={
            !verified || pending || unchanged || product.status !== "active"
          }
          type="submit"
        >
          {t(unchanged ? "saved" : "save")}
        </Action>
        {price && (
          <Action
            disabled={pending}
            type="submit"
            formNoValidate
            name="action"
            value="remove"
          >
            {t("remove")}
          </Action>
        )}
      </div>
    </form>
  );
}

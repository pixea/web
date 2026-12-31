"use client";
import { FieldLabel } from "@/components/field-label";
import { useActionState, useState } from "react";
import { useToastAfter } from "@/components/toast/toast";
import { useLocale, useTranslations } from "next-intl";
import { Button, TextField } from "@radix-ui/themes";
import type { Product } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { money, percentage } from "@/shop/copy";
import { priceExample, type CustomerPrice } from "@/shop/customer-prices";
import { saveCustomerPrice } from "@/shop/save-price";

const select =
  "h-10 min-w-0 w-full rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal";

export default function Prices({
  user,
  products,
  prices,
  verified,
}: {
  user: string;
  products: Product[];
  prices: CustomerPrice[];
  verified: boolean;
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
      className="my-8 space-y-4 border-t border-gray-6 pt-5 text-sm font-medium [&_input]:font-normal"
    >
      <h2 className="text-lg font-semibold">{t("title")}</h2>
      {!verified && (
        <p className="font-normal text-gray-11">{t("verification")}</p>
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
  const [options, setOptions] = useState(
    product.configuration.map(
      (field) =>
        field.default ||
        (field.type === "radio-card" && field.required
          ? field.options[0]?.id
          : "") ||
        "",
    ),
  );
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
      <div className="space-y-4 rounded-3 bg-gray-2 p-4">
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
      <div className="flex flex-wrap gap-3">
        <Button
          size="3"
          disabled={
            !verified || pending || unchanged || product.status !== "active"
          }
          type="submit"
        >
          {t(unchanged ? "saved" : "save")}
        </Button>
        {price && (
          <Button
            size="3"
            disabled={pending}
            color="gray"
            variant="soft"
            type="submit"
            formNoValidate
            name="action"
            value="remove"
          >
            {t("remove")}
          </Button>
        )}
      </div>
    </form>
  );
}

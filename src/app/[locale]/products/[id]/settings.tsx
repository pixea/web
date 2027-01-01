"use client";

import { Action, IconAction } from "@/components/workspace-ui";
import { MarginLevel } from "@/components/margin-level";
import { useReorder } from "@/components/reorder";
import type { Product } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import {
  pricedBySize,
  priceBySize,
  scalePrices,
  unitPrice,
} from "@/shop/products/prices";
import type { Preferences } from "@/shop/settings/preferences";
import type { Tab } from "./form";
import { FieldLabel } from "@/components/field-label";
import { TrashIcon } from "@heroicons/react/24/outline";
import Image from "next/image";
import { useState } from "react";
import { TextField } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import {
  productSchema,
  type ProductPayload,
  type RadioCardConfiguration,
} from "@/db/validation";

const settings = productSchema.pick({ size: true, configuration: true });
type Question = ProductPayload["configuration"][number];
type Label = Question["name"];

function newChoice(): RadioCardConfiguration["options"][number] {
  return {
    id: crypto.randomUUID(),
    name: { sk: "", en: "" },
    price: { type: "fixed", cost: 0, margin: 0 },
  };
}

function Names({
  label,
  value,
  onChange,
  slug,
}: {
  label: string;
  slug?: boolean;
  value: Label;
  onChange: (name: Label) => void;
}) {
  return (
    <div className="grid min-w-0 flex-1 grid-cols-2 gap-3">
      {(["sk", "en"] as const).map((locale) => (
        <label key={locale} className="min-w-0 space-y-1.5 text-sm font-medium">
          <span>
            <FieldLabel required>
              {label} ({locale.toUpperCase()})
            </FieldLabel>
          </span>
          <TextField.Root
            size="3"
            required
            pattern={slug ? "[a-zA-Z0-9][a-zA-Z0-9_\\-]*" : undefined}
            value={value[locale]}
            onChange={(event) =>
              onChange({ ...value, [locale]: event.target.value })
            }
          />
        </label>
      ))}
    </div>
  );
}

function RowActions<T>({
  items,
  index,
  onChange,
  keepOne,
  handle,
}: {
  items: T[];
  index: number;
  onChange: (items: T[]) => void;
  keepOne?: boolean;
  handle: React.ReactNode;
}) {
  const t = useTranslations("Settings");
  return (
    <div className="flex items-center gap-1.5">
      {handle}
      <IconAction
        type="button"
        label={t("remove")}
        danger
        disabled={keepOne && items.length === 1}
        onClick={() => onChange(items.filter((_, i) => i !== index))}
      >
        <TrashIcon className="size-4" />
      </IconAction>
    </div>
  );
}

function Choices({
  field,
  onChange,
}: {
  field: RadioCardConfiguration;
  onChange: (next: Question) => void;
}) {
  const t = useTranslations("Settings");
  const setOptions = (options: RadioCardConfiguration["options"]) => {
    const selected = options.find((option) => option.id === field.default);
    onChange({ ...field, options, default: selected?.id });
  };
  const { row, handle } = useReorder(field.options, setOptions);
  return (
    <>
      {field.options.map((option, i) => (
        <fieldset
          key={option.id}
          {...row(i)}
          className="flex min-w-0 flex-col gap-2 border-b border-gray-6 pb-3 last-of-type:border-b-0 sm:flex-row sm:items-end sm:gap-4"
        >
          <legend className="sr-only">
            {t("choice")} {i + 1}
          </legend>
          <Names
            label={t("choice")}
            value={option.name}
            onChange={(name) =>
              setOptions(field.options.with(i, { ...option, name }))
            }
          />
          <div className="flex items-center justify-between gap-3">
            <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
              <input
                type="checkbox"
                checked={option.id === field.default}
                onChange={(event) =>
                  onChange({
                    ...field,
                    default: event.target.checked ? option.id : undefined,
                  })
                }
              />
              {t("default")}
            </label>
            <RowActions
              items={field.options}
              index={i}
              onChange={setOptions}
              keepOne
              handle={handle(i)}
            />
          </div>
        </fieldset>
      ))}
      <Action
        type="button"
        onClick={() => setOptions([...field.options, newChoice()])}
      >
        {t("addChoice")}
      </Action>
    </>
  );
}

function productSlug(name: string) {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export default function Settings({
  value,
  onChange,
  creating,
  part,
  product: priced,
  limits,
}: {
  creating: boolean;
  /** Only one part at a time once the product exists. */
  part: Exclude<Tab, "json">;
  /** The product as customers would get it, when it is complete. */
  product?: Product;
  limits: Preferences["margin"];
  value: string;
  onChange: (value: string, whole?: boolean) => void;
}) {
  const t = useTranslations("Settings");
  let product: ProductPayload | undefined;
  try {
    product = JSON.parse(value);
    if (creating) product = productSchema.parse(product);
    else if (!settings.safeParse(product).success) product = undefined;
  } catch {
    product = undefined;
  }
  if (!product) return <p role="alert">{t("invalid")}</p>;
  return (
    <div className="space-y-5 [&_input[type=checkbox]]:size-[18px] [&_input[type=checkbox]]:accent-[var(--action)] [&_input]:scroll-mt-32">
      {(creating || part === "basics") && (
        <Basics
          product={product}
          creating={creating}
          change={(update) =>
            onChange(JSON.stringify({ ...product, ...update }, null, 2), true)
          }
        />
      )}
      {(creating || part === "sizes") && (
        <Sizes
          product={product}
          priced={priced}
          limits={limits}
          change={(update, whole) =>
            onChange(JSON.stringify({ ...product, ...update }, null, 2), whole)
          }
        />
      )}
      {(creating || part === "options") && (
        <Questions
          questions={product.configuration}
          change={(configuration) =>
            onChange(JSON.stringify({ ...product, configuration }, null, 2))
          }
        />
      )}
    </div>
  );
}

function Basics({
  product,
  creating,
  change,
}: {
  product: ProductPayload;
  creating: boolean;
  change: (update: Partial<ProductPayload>) => void;
}) {
  const sk = useLocale() === "sk";
  const t = useTranslations("Products");
  const limit = (key: "min" | "max", label: string) => (
    <label className="min-w-0 space-y-1.5 text-sm font-medium">
      <FieldLabel required={false}>{label}</FieldLabel>
      <TextField.Root
        size="3"
        type="number"
        min={1}
        step={1}
        value={
          product.files.max === undefined && key === "max"
            ? ""
            : (product.files[key] ?? "")
        }
        onChange={({ target }) =>
          change({
            files: {
              ...product.files,
              [key]: target.value ? Number(target.value) : undefined,
            },
          })
        }
      />
    </label>
  );
  return (
    <>
      <section className="card !gap-4">
        <h2>{sk ? "Názov a popis" : "Name and description"}</h2>
        <Names
          label={t("name")}
          value={product.name}
          onChange={(name) => {
            const slug = { ...product.slug };
            // The address of a product people already know stays as it is.
            if (creating)
              for (const lang of ["sk", "en"] as const) {
                if (slug[lang] === productSlug(product.name[lang]))
                  slug[lang] = productSlug(name[lang]);
              }
            change({ name, slug });
          }}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          {(["sk", "en"] as const).map((lang) => (
            <label key={lang} className="grid gap-1.5 text-sm font-medium">
              <FieldLabel required={false}>
                {t("description")} ({lang.toUpperCase()})
              </FieldLabel>
              <textarea
                className="input h-auto py-2 font-normal"
                rows={4}
                value={product.description?.[lang] ?? ""}
                onChange={({ target }) =>
                  change({
                    description: {
                      ...product.description,
                      [lang]: target.value,
                    },
                  })
                }
              />
            </label>
          ))}
        </div>
        {creating && (
          <Names
            slug
            label={t("slug")}
            value={product.slug}
            onChange={(slug) => change({ slug })}
          />
        )}
      </section>
      <section className="card !gap-4">
        <h2>{sk ? "Obrázok" : "Picture"}</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {pictures.map((file) => (
            <label
              key={file}
              className="relative cursor-pointer overflow-hidden rounded-xl border-2 border-transparent has-[:checked]:border-[var(--action)] has-[:focus-visible]:outline"
            >
              <input
                type="radio"
                name="picture"
                className="sr-only"
                aria-label={file.replace(".jpg", "")}
                checked={product.image === file}
                onChange={() => change({ image: file })}
              />
              <Image
                src={"/products/" + file}
                alt=""
                width={240}
                height={160}
                className="aspect-[3/2] w-full object-cover"
              />
            </label>
          ))}
        </div>
      </section>
      <section className="card !gap-4">
        <h2>{sk ? "Fotky v objednávke" : "Photos in an order"}</h2>
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            checked={product.files.piecePerFile}
            onChange={(event) =>
              change({
                files: { ...product.files, piecePerFile: event.target.checked },
              })
            }
          />
          {t("perFile")}
        </label>
        <div className="grid grid-cols-2 gap-3">
          {limit("min", sk ? "Najmenej fotiek" : "Fewest photos")}
          {limit("max", sk ? "Najviac fotiek" : "Most photos")}
        </div>
      </section>
    </>
  );
}

const pictures = ["photo.jpg", "canvas.jpg", "panel.jpg", "custom.jpg"];

function Sizes({
  product,
  priced,
  limits,
  change,
}: {
  product: ProductPayload;
  priced?: Product;
  limits: Preferences["margin"];
  change: (update: Partial<ProductPayload>, whole?: boolean) => void;
}) {
  const t = useTranslations("Settings");
  const locale = useLocale() as Locales;
  const sk = locale === "sk";
  const [percent, setPercent] = useState("");
  const sizes = product.size.options;
  const table = pricedBySize(product);
  const setSizes = (options: ProductPayload["size"]["options"]) =>
    change({ size: { ...product.size, options } });
  const { row, handle } = useReorder(sizes, setSizes);
  const base = priced ?? {
    ...product,
    id: "draft",
    image: null,
    created: "",
    updated: "",
    position: null,
    materialRules: null,
  };
  const scaled = Number(percent);
  function facts(index: number) {
    const { cents, cost } = priced ? unitPrice(priced, index) : {};
    const [width, height] = sizes[index].dimensions;
    // Enough for a sharp print at 200 pixels per inch.
    const pixels = [width, height].map((mm) => Math.ceil((mm / 25.4) * 200));
    return (
      <div className="flex min-h-8 flex-wrap items-center gap-x-4 gap-y-1 text-[0.9375rem] tabular-nums">
        {!table && (
          <span>
            {sk ? "Cena " : "Price "}
            <strong>{cents === undefined ? "—" : money(cents, locale)}</strong>
          </span>
        )}
        {priced && (
          <span className="text-[var(--muted)]">
            {cost === undefined
              ? sk
                ? "chýba náklad na materiál"
                : "material cost missing"
              : (sk ? "materiál " : "material ") + money(cost, locale)}
          </span>
        )}
        {!!cents && cost !== undefined && (
          <MarginLevel ratio={(cents - cost) / cents} limits={limits} />
        )}
        {width > 0 && height > 0 && (
          <span className="text-[var(--muted)]">
            {sk ? "fotka aspoň " : "photo at least "}
            {pixels.map((n) => n.toLocaleString(locale)).join(" × ")} px
          </span>
        )}
      </div>
    );
  }
  return (
    <>
      <section className="card">
        <h2>{sk ? "Rozmery a ceny" : "Sizes and prices"}</h2>
        {sizes.map((size, index) => (
          <fieldset
            key={index}
            {...row(index)}
            className="grid min-w-0 gap-2 border-b border-[var(--line)] pb-4 last-of-type:border-b-0 data-[held]:opacity-60"
          >
            <legend className="sr-only">
              {t("size")} {index + 1}
            </legend>
            <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end sm:gap-4">
              <div
                className={`grid flex-1 gap-3 ${table ? "grid-cols-3" : "grid-cols-2"}`}
              >
                {(["width", "height"] as const).map((axis, i) => (
                  <label
                    key={axis}
                    className="min-w-0 space-y-1.5 text-sm font-medium"
                  >
                    <FieldLabel required>
                      <span>{t(axis)} (mm)</span>
                    </FieldLabel>
                    <TextField.Root
                      size="3"
                      type="number"
                      inputMode="decimal"
                      step="any"
                      min="0.01"
                      value={size.dimensions[i] || ""}
                      required
                      onChange={(event) =>
                        setSizes(
                          sizes.with(index, {
                            ...size,
                            dimensions: size.dimensions.with(
                              i,
                              Number(event.target.value),
                            ),
                          }),
                        )
                      }
                    />
                  </label>
                ))}
                {table && (
                  <label className="min-w-0 space-y-1.5 text-sm font-medium">
                    <FieldLabel required>
                      {sk ? "Cena (€)" : "Price (€)"}
                    </FieldLabel>
                    <TextField.Root
                      size="3"
                      type="number"
                      inputMode="decimal"
                      step="0.01"
                      min="0"
                      required
                      value={size.price ?? ""}
                      onChange={(event) =>
                        setSizes(
                          sizes.with(index, {
                            ...size,
                            price:
                              event.target.value === ""
                                ? undefined
                                : Number(event.target.value),
                          }),
                        )
                      }
                    />
                  </label>
                )}
              </div>
              <div className="flex items-center justify-between gap-3">
                <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={!!size.common}
                    onChange={(event) =>
                      setSizes(
                        sizes.map((entry, i) => ({
                          ...entry,
                          common: i === index && event.target.checked,
                        })),
                      )
                    }
                  />
                  {t("default")}
                </label>
                <RowActions
                  items={sizes}
                  index={index}
                  onChange={setSizes}
                  keepOne
                  handle={handle(index)}
                />
              </div>
            </div>
            {facts(index)}
          </fieldset>
        ))}
        <div>
          <Action
            type="button"
            onClick={() => setSizes([...sizes, { dimensions: [0, 0] }])}
          >
            {t("addSize")}
          </Action>
        </div>
      </section>
      <section className="card" data-tone="quiet">
        <h2>{sk ? "Ako sa počíta cena" : "How the price is worked out"}</h2>
        {table ? (
          <p>
            {sk
              ? "Každý rozmer má vlastnú cenu za kus. Príplatky za možnosti sa k nej pripočítajú."
              : "Each size has its own price per piece. Extra charges for options are added to it."}
          </p>
        ) : (
          <>
            <p>
              {product.pricing?.formula ? (
                <>
                  {sk ? "Podľa vzorca " : "By the formula "}
                  <code className="[overflow-wrap:anywhere]">
                    {product.pricing.formula}
                  </code>
                </>
              ) : sk ? (
                "Cena zatiaľ nie je nastavená."
              ) : (
                "No price is set yet."
              )}
            </p>
            <p className="text-[0.9375rem] text-[var(--muted)]">
              {sk
                ? "Môžete prejsť na cenu pre každý rozmer. Začne dnešnou cenou za kus a vzorec nahradí, preto prestanú platiť množstevné ceny aj prepočet podľa nákladov."
                : "You can switch to a price for each size. It starts from today’s price per piece and replaces the formula, so quantity prices and recalculation by cost stop applying."}
            </p>
            <div>
              <Action
                type="button"
                onClick={() => change(priceBySize(base), true)}
              >
                {sk ? "Nastaviť cenu pre každý rozmer" : "Set a price per size"}
              </Action>
            </div>
          </>
        )}
        {product.pricing?.formula && (
          <div className="flex flex-wrap items-end gap-3 border-t border-[var(--line)] pt-4">
            <label className="grid w-40 gap-1.5 text-sm font-medium">
              {sk ? "Zmeniť všetky ceny o" : "Change all prices by"}
              <TextField.Root
                size="3"
                form=""
                type="number"
                min={-90}
                max={500}
                step={1}
                placeholder="5"
                value={percent}
                onChange={({ target }) => setPercent(target.value)}
              >
                <TextField.Slot side="right">%</TextField.Slot>
              </TextField.Root>
            </label>
            <Action
              type="button"
              disabled={!scaled || scaled < -90 || scaled > 500}
              onClick={() => {
                change(scalePrices(base, scaled), true);
                setPercent("");
              }}
            >
              {sk ? "Prepočítať" : "Recalculate"}
            </Action>
          </div>
        )}
      </section>
    </>
  );
}

function Questions({
  questions,
  change: setQuestions,
}: {
  questions: Question[];
  change: (questions: Question[]) => void;
}) {
  const t = useTranslations("Settings");
  const { row, handle } = useReorder(questions, setQuestions);
  function addQuestion(type: Question["type"]) {
    const base = {
      id: "q" + crypto.randomUUID().replaceAll("-", ""),
      name: { sk: "", en: "" },
    };
    setQuestions([
      ...questions,
      type === "textarea"
        ? { ...base, type }
        : { ...base, type, options: [newChoice()] },
    ]);
  }
  return (
    <section className="card">
      <h2>{t("questions")}</h2>
      {questions.map((field, index) => {
        const setQuestion = (next: Question) =>
          setQuestions(questions.with(index, next));
        return (
          <fieldset
            key={field.id}
            {...row(index)}
            className="card data-[held]:opacity-60"
          >
            <legend className="sr-only">
              {t("question")} {index + 1}
            </legend>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-semibold">
                {t("question")} {index + 1}
              </h3>
              <div className="flex flex-1 basis-full sm:basis-auto items-center justify-between gap-1 sm:justify-end sm:gap-5">
                <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
                  <input
                    type="checkbox"
                    checked={!!field.required}
                    onChange={(event) =>
                      setQuestion({
                        ...field,
                        required: event.target.checked,
                      })
                    }
                  />
                  {t("required")}
                </label>
                <RowActions
                  items={questions}
                  index={index}
                  onChange={setQuestions}
                  handle={handle(index)}
                />
              </div>
            </div>
            <Names
              label={t("question")}
              value={field.name}
              onChange={(name) => setQuestion({ ...field, name })}
            />
            {field.type === "radio-card" ? (
              <div className="space-y-4 border-t border-gray-6 pt-4">
                <Choices field={field} onChange={setQuestion} />
              </div>
            ) : (
              <label className="block space-y-1 text-sm font-medium">
                <FieldLabel required={false}>
                  <span>{t("defaultText")}</span>
                </FieldLabel>
                <TextField.Root
                  size="3"
                  value={field.default ?? ""}
                  onChange={(event) =>
                    setQuestion({
                      ...field,
                      default: event.target.value || undefined,
                    })
                  }
                />
              </label>
            )}
          </fieldset>
        );
      })}
      <div className="flex flex-wrap gap-3">
        <Action type="button" onClick={() => addQuestion("radio-card")}>
          {t("addQuestion")}
        </Action>
        <Action type="button" onClick={() => addQuestion("textarea")}>
          {t("addText")}
        </Action>
      </div>
    </section>
  );
}

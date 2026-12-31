import { FieldLabel } from "@/components/field-label";
import { useEffect, useRef, useState } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import MaterialFields, {
  blankMaterial,
  readMaterial,
  type MaterialDraft,
} from "@/components/material-fields";
import type { Locales } from "@/i18n/locales";
import {
  estimateMaterials,
  materialVariants,
  rulesSchema,
  validRules,
  type MaterialRule,
} from "@/shop/materials";
import { money } from "@/shop/copy";
import { quoteItem } from "@/utils/pricing";
import { parseProduct } from "@/shop/products/validation";
import type { Product } from "@/db/schema";

type Draft = MaterialDraft & Pick<MaterialRule, "dimensions" | "choices">;
const selectClass =
  "h-10 min-w-0 rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal aria-[invalid=true]:border-red-9 aria-[invalid=true]:text-red-11";

export function materialPreview(value: string, drafts: Draft[]) {
  const parsed = parseProduct(value);
  if (!parsed.ok) return parsed;
  const rules = rulesSchema.safeParse(drafts.map(readMaterial));
  const valid = rules.success && validRules(parsed.product, rules.data);
  const product: Product = {
    ...parsed.product,
    id: "sample",
    status: "active",
    image: null,
    created: "",
    updated: "",
    materialRules: valid ? rules.data : null,
  };
  return {
    ok: true as const,
    product,
    variants: valid ? materialVariants(product, rules.data) : undefined,
  };
}

export default function Materials({
  preview,
  drafts,
  change,
  review,
}: {
  preview: ReturnType<typeof materialPreview>;
  drafts: Draft[];
  change: (next: Draft[]) => void;
  review: boolean;
}) {
  const t = useTranslations("Materials");
  const settings = useTranslations("Settings");
  const locale = useLocale() as Locales;
  const [focusNew, setFocusNew] = useState(false);
  if (!preview.ok) return <p role="alert">{settings(preview.issue)}</p>;
  const { product, variants } = preview;
  function add(selection: Pick<Draft, "dimensions" | "choices">) {
    setFocusNew(true);
    change([...drafts, { ...blankMaterial, ...selection }]);
  }
  const sizes = product.size.options;
  const fields = product.configuration.filter(
    (field) => field.type === "radio-card",
  );
  return (
    <div className="max-w-3xl space-y-4 [&_input]:scroll-mt-32 [&_select]:scroll-mt-32">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-xl font-semibold">{t("title")}</h2>
        <a
          href="#price-preview"
          className="py-2 text-sm font-medium text-blue-11 hover:underline"
        >
          {t("preview")} ↓
        </a>
      </div>
      <p className="text-sm text-gray-11">{t("matching")}</p>
      {drafts.map((draft, i) => {
        const edit = (next: Draft) => change(drafts.with(i, next));
        const index = draft.dimensions
          ? sizes.findIndex((s) =>
              s.dimensions.every((n, j) => n === draft.dimensions?.[j]),
            )
          : null;
        return (
          <fieldset
            key={i}
            className="min-w-0 space-y-4 rounded-4 border border-gray-6 p-4"
          >
            <legend className="sr-only">
              {t("name")} {i + 1}
            </legend>
            <MaterialFields
              draft={draft}
              autoFocus={focusNew && i === drafts.length - 1}
              onChange={edit}
              remove={() => change(drafts.filter((_, idx) => idx !== i))}
              usage={t(product.files.piecePerFile ? "perCopy" : "perSet")}
            />
            <div className="grid gap-3 min-[370px]:grid-cols-2 text-sm font-medium sm:grid-cols-3">
              <label className="grid min-w-0 gap-1.5 [overflow-wrap:anywhere]">
                <span>
                  {settings("size")}
                  {index === -1 &&
                    " · " + draft.dimensions?.join(" × ") + " mm"}
                </span>
                <select
                  className={selectClass}
                  aria-invalid={index === -1}
                  value={index ?? ""}
                  onChange={(event) => {
                    const selected = event.target.value;
                    edit({
                      ...draft,
                      dimensions: selected
                        ? (sizes[Number(selected)].dimensions as [
                            number,
                            number,
                          ])
                        : undefined,
                    });
                  }}
                >
                  <option value="">{t("all")}</option>
                  {index === -1 && (
                    <option value="-1" disabled>
                      {t("removed")}
                    </option>
                  )}
                  {sizes.map(({ dimensions }, j) => (
                    <option key={j} value={j}>
                      {dimensions.join(" × ")} mm
                    </option>
                  ))}
                </select>
              </label>
              {fields.map((field) => {
                const choice = draft.choices.find((c) => c.id === field.id);
                const options = field.options.map((o) => ({
                  id: o.id,
                  name: o.name[locale],
                }));
                if (!field.required) options.push({ id: "", name: t("none") });
                const index = choice
                  ? options.findIndex((o) => o.id === choice.value)
                  : null;
                return (
                  <label
                    key={field.id}
                    className="grid min-w-0 gap-1.5 [overflow-wrap:anywhere]"
                  >
                    <FieldLabel required={!!field.required}>
                      {field.name[locale]}
                    </FieldLabel>
                    <select
                      className={selectClass}
                      aria-invalid={index === -1}
                      value={index ?? ""}
                      onChange={(event) => {
                        const choices = draft.choices.filter(
                          (c) => c.id !== field.id,
                        );
                        if (event.target.value)
                          choices.push({
                            id: field.id,
                            value: options[Number(event.target.value)].id,
                          });
                        edit({ ...draft, choices });
                      }}
                    >
                      <option value="">{t("all")}</option>
                      {index === -1 && (
                        <option value="-1" disabled>
                          {t("removed")}
                        </option>
                      )}
                      {options.map((option, j) => (
                        <option key={option.id} value={j}>
                          {option.name}
                        </option>
                      ))}
                    </select>
                  </label>
                );
              })}
            </div>
            {draft.choices.some((c) => !fields.some((f) => f.id === c.id)) && (
              <Button
                type="button"
                variant="outline"
                color="red"
                highContrast
                onClick={() =>
                  edit({
                    ...draft,
                    choices: draft.choices.filter((c) =>
                      fields.some((f) => f.id === c.id),
                    ),
                  })
                }
              >
                {t("clean")}
              </Button>
            )}
          </fieldset>
        );
      })}
      <Button
        type="button"
        variant="soft"
        onClick={() => add({ choices: [] })}
        size="3"
        disabled={drafts.length >= 100}
      >
        {t("add")}
      </Button>
      <Preview
        product={product}
        variants={variants}
        review={review}
        add={drafts.length < 100 ? add : undefined}
      />
    </div>
  );
}

function Preview({
  product,
  variants,
  review,
  add,
}: {
  product: Product;
  variants?: ReturnType<typeof materialVariants>;
  review: boolean;
  add?: (selection: Pick<Draft, "dimensions" | "choices">) => void;
}) {
  const t = useTranslations("Materials");
  const settings = useTranslations("Settings");
  const locale = useLocale() as Locales;
  const count = Math.max(1, product.files.min ?? 1);
  const min = product.files.piecePerFile ? count : 1;
  const [sample, setSample] = useState(String(min));
  const [page, setPage] = useState(0);
  const [onlyMissing, setOnlyMissing] = useState(review);
  const section = useRef<HTMLElement>(null);
  useEffect(() => {
    if (review) section.current?.focus();
  }, [review]);
  const quantity = Number(sample);
  const valid =
    quantity >= min && Number.isInteger(quantity) && quantity <= 999;
  const missing = variants?.missing;
  const filtered = !!missing?.length && onlyMissing;
  const total = filtered ? missing.length : (variants?.total ?? 0);
  const limit = 12;
  const offset =
    Math.min(page, Math.max(0, Math.ceil(total / limit) - 1)) * limit;
  const rows =
    variants &&
    valid &&
    Array.from({ length: Math.min(limit, total - offset) }, (_, i) => {
      const index = filtered ? missing[offset + i] : offset + i;
      const { size, configuration } = variants.variant(index);
      const choices = configuration.filter(
        (_, j) => product.configuration[j].type === "radio-card",
      );
      const labels = [
        size.dimensions.join(" × ") + " mm",
        ...product.configuration.flatMap((field, j) =>
          field.type === "radio-card"
            ? [
                field.options.find((o) => o.id === configuration[j].value)
                  ?.name[locale] ?? t("none"),
              ]
            : [],
        ),
      ].join(" · ");
      const item = {
        id: "preview",
        productId: product.id,
        size,
        configuration,
        files: {
          pieces: quantity,
          items: Array.from({ length: Math.min(count, 1000) }, (_, i) => ({
            id: String(i),
            name: "",
            size: 1,
            s3Key: "",
            hasThumbnail: false,
            pieces: i === 0 ? quantity - min + 1 : 1,
          })),
        },
      };
      const estimate = estimateMaterials(product.materialRules, item, quantity);
      const quote = quoteItem(product, item);
      return (
        <tr className="border-b border-gray-6" key={index}>
          <th
            scope="row"
            className="py-3 pr-2 text-left font-medium [overflow-wrap:anywhere]"
          >
            {labels}
          </th>
          <td className="pr-3">
            {estimate ? (
              money(estimate.cents, locale)
            ) : add && !variants.covered(item) ? (
              <button
                type="button"
                className="min-h-11 whitespace-nowrap font-medium text-blue-11 hover:underline"
                aria-label={t("fill", { variant: labels })}
                onClick={() => {
                  setOnlyMissing(false);
                  setPage(Math.floor(index / limit));
                  add({ dimensions: size.dimensions, choices });
                }}
              >
                {t("missing")} +
              </button>
            ) : (
              <span className="text-yellow-11">{t("missing")}</span>
            )}
          </td>
          <td>
            {quote.ok ? (
              money(quote.cents, locale)
            ) : (
              <span className="text-red-12">{t("blocked")}</span>
            )}
          </td>
        </tr>
      );
    });
  return (
    <section
      id="price-preview"
      ref={section}
      tabIndex={-1}
      className="scroll-mt-32 space-y-4 border-t border-gray-6 pt-5 focus:outline-none"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{t("preview")}</h2>
        <label className="flex items-center gap-2 text-sm">
          {t(product.files.piecePerFile ? "copies" : "sets")}
          <TextField.Root
            size="3"
            className="w-20"
            inputMode="numeric"
            form=""
            type="number"
            value={sample}
            min={min}
            max="999"
            onChange={(e) => setSample(e.target.value)}
          />
        </label>
      </div>
      {variants && !missing && (
        <p className="text-sm text-gray-11">{t("paged")}</p>
      )}
      {missing && missing.length > 0 && (
        <label className="flex min-h-10 items-center gap-2 text-sm font-medium">
          <input
            type="checkbox"
            className="size-[18px] shrink-0 accent-blue-9"
            checked={filtered}
            onChange={(event) => {
              setOnlyMissing(event.target.checked);
              setPage(0);
            }}
          />
          {t("onlyMissing", { count: missing.length, total: variants.total })}
        </label>
      )}
      {!variants ? (
        <p className="text-sm text-gray-11">{settings("invalidMaterial")}</p>
      ) : !valid ? (
        <p role="alert" className="text-sm text-red-12">
          {t("range", { min })}
        </p>
      ) : (
        <table className="w-full text-right text-sm tabular-nums [&_th]:pb-3 [&_td]:[overflow-wrap:anywhere]">
          <thead className="bg-gray-2 text-gray-11 [&_th]:pt-3">
            <tr>
              <th className="text-left">{t("variant")}</th>
              <th className="pr-3">{t("estimate")}</th>
              <th>{t("price")}</th>
            </tr>
          </thead>
          <tbody>{rows}</tbody>
        </table>
      )}
      {rows && total > limit && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Button
            type="button"
            variant="soft"
            disabled={!offset}
            onClick={() => setPage(offset / limit - 1)}
          >
            {t("previous")}
          </Button>
          <span>
            {offset + 1}–{offset + rows.length} / {total}
          </span>
          <Button
            type="button"
            variant="soft"
            disabled={offset + limit >= total}
            onClick={() => setPage(offset / limit + 1)}
          >
            {t("next")}
          </Button>
        </div>
      )}
    </section>
  );
}

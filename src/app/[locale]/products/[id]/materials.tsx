import { useState } from "react";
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
  rulesSchema,
  validRules,
  type MaterialRule,
} from "@/shop/materials";
import { money } from "@/shop/copy";
import { quoteItem } from "@/utils/pricing";
import { parseProduct } from "../validation";
import type { Product } from "@/db/schema";

type Draft = MaterialDraft & Pick<MaterialRule, "dimensions" | "choices">;
const selectClass =
  "h-10 min-w-0 rounded-3 border border-gray-7 bg-panel-solid px-2 text-base font-normal";

export default function Materials({
  value,
  drafts,
  change,
}: {
  value: string;
  drafts: Draft[];
  change: (next: Draft[]) => void;
}) {
  const t = useTranslations("Materials");
  const settings = useTranslations("Settings");
  const locale = useLocale() as Locales;
  const parsed = parseProduct(value);
  if (!parsed.ok) return <p role="alert">{settings(parsed.issue)}</p>;
  const product = parsed.product;
  const sizes = product.size.options;
  const fields = product.configuration.filter(
    (field) => field.type === "radio-card",
  );
  const rules = rulesSchema.safeParse(drafts.map(readMaterial));
  return (
    <div className="max-w-3xl space-y-5">
      <h2 className="text-xl font-semibold">{t("title")}</h2>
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
              onChange={edit}
              remove={() => change(drafts.filter((_, idx) => idx !== i))}
              usage={t(product.files.piecePerFile ? "perCopy" : "perSet")}
            />
            <div className="grid gap-3 xs:grid-cols-2 text-sm font-medium sm:grid-cols-3">
              <label className="grid min-w-0 gap-1.5">
                {settings("size")}
                <select
                  className={selectClass}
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
                  <label key={field.id} className="grid min-w-0 gap-1.5">
                    {field.name[locale]}
                    <select
                      className={selectClass}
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
        onClick={() => change([...drafts, { ...blankMaterial, choices: [] }])}
      >
        {t("add")}
      </Button>
      {rules.success && validRules(product, rules.data) ? (
        <Preview
          product={{
            ...product,
            id: "sample",
            status: "active",
            image: null,
            created: "",
            updated: "",
            materialRules: rules.data,
          }}
        />
      ) : (
        <p className="text-sm text-gray-11">{settings("invalidMaterial")}</p>
      )}
    </div>
  );
}

function Preview({ product }: { product: Product }) {
  const t = useTranslations("Materials");
  const locale = useLocale() as Locales;
  const count = Math.max(1, product.files.min ?? 1);
  const min = product.files.piecePerFile ? count : 1;
  const [sample, setSample] = useState(String(min));
  const [offset, setOffset] = useState(0);
  const quantity = Number(sample);
  const options = product.configuration.map((f) =>
    f.type === "textarea"
      ? [f.default || "…"]
      : [...f.options.map((o) => o.id), ...(!f.required ? [""] : [])],
  );
  const perSize = options.reduce((total, list) => total * list.length, 1);
  const total = product.size.options.length * perSize;
  const limit = 12;
  const rows = Array.from(
    { length: Math.min(limit, total - offset) },
    (_, i) => {
      const dimensions = product.size.options[
        Math.floor((offset + i) / perSize)
      ].dimensions as [number, number];
      const labels = [dimensions.join(" × ") + " mm"];
      let n = offset + i;
      const configuration = product.configuration.map((field, j) => {
        const value = options[j][n % options[j].length];
        n = Math.floor(n / options[j].length);
        if (field.type === "radio-card")
          labels.push(
            field.options.find((o) => o.id === value)?.name[locale] ??
              t("none"),
          );
        return { id: field.id, value };
      });
      const item = {
        id: "preview",
        productId: product.id,
        size: { dimensions },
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
        <tr className="border-b border-gray-6" key={offset + i}>
          <th
            scope="row"
            className="py-3 pr-2 text-left font-medium [overflow-wrap:anywhere]"
          >
            {labels.join(" · ")}
          </th>
          <td className="pr-3">
            {estimate ? (
              money(estimate.cents, locale)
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
    },
  );
  return (
    <section className="space-y-4 border-t border-gray-6 pt-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{t("preview")}</h2>
        <label className="flex items-center gap-2 text-sm">
          {t(product.files.piecePerFile ? "copies" : "sets")}
          <TextField.Root
            size="3"
            className="w-20"
            type="number"
            value={sample}
            min={min}
            max="999"
            onChange={(e) => setSample(e.target.value)}
          />
        </label>
      </div>
      {quantity >= min && Number.isInteger(quantity) && quantity <= 999 && (
        <table className="w-full text-right text-sm tabular-nums [&_th]:pb-3">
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
      {total > limit && (
        <div className="flex items-center justify-between gap-3">
          <Button
            type="button"
            variant="soft"
            disabled={!offset}
            onClick={() => setOffset(offset - limit)}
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
            onClick={() => setOffset(offset + limit)}
          >
            {t("next")}
          </Button>
        </div>
      )}
    </section>
  );
}

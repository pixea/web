"use client";

import { useState, useTransition } from "react";
import { Button } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import MaterialFields, {
  blankMaterial,
  draftMaterial,
  readMaterial,
  type MaterialDraft,
} from "@/components/material-fields";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { materialRecord, type MaterialRecord } from "@/shop/materials";
import { recordMaterials } from "@/shop/record-materials";
import { useToastAfter } from "@/components/toast/toast";

export default function Usage({
  orderId,
  itemId,
  estimate,
  actual,
}: {
  orderId: string;
  itemId: string;
  estimate?: MaterialRecord;
  actual?: MaterialRecord;
}) {
  const locale = useLocale() as Locales;
  const t = useTranslations("Materials");
  const [drafts, setDrafts] = useState<MaterialDraft[]>(
    () => (actual ?? estimate)?.entries.map(draftMaterial) ?? [blankMaterial],
  );
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  useToastAfter(pending, () =>
    error ? { type: "error", message: t(error) } : null,
  );
  const entries = drafts.map(readMaterial);
  const preview = materialRecord(itemId, entries);
  const saved =
    !!actual && JSON.stringify(entries) === JSON.stringify(actual.entries);
  const confirm =
    !!estimate &&
    !actual &&
    JSON.stringify(entries) === JSON.stringify(estimate.entries);
  function change(next: MaterialDraft[]) {
    setDrafts(next);
    setError("");
  }

  return (
    <form
      className="space-y-3 pb-5"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          try {
            const result = await recordMaterials(
              orderId,
              itemId,
              actual ?? null,
              entries,
            );
            setError(result === "saved" ? "" : result);
          } catch {
            setError("retry");
          }
        });
      }}
    >
      {estimate && (
        <ul className="text-sm text-gray-11">
          {estimate.entries.map((entry, i) => (
            <li key={i} className="break-words">
              {t("estimate")} · {entry.name} ·{" "}
              {entry.quantity.toLocaleString(locale, {
                maximumFractionDigits: 4,
              })}{" "}
              {entry.unit} ×{" "}
              {entry.unitCost.toLocaleString(locale, {
                style: "currency",
                currency: "EUR",
                maximumFractionDigits: 4,
              })}
            </li>
          ))}
        </ul>
      )}
      <fieldset disabled={pending} className="min-w-0 space-y-3">
        <legend className="font-medium">{t("usage")}</legend>
        {!estimate && !actual && (
          <p className="text-sm text-gray-11">{t("free")}</p>
        )}
        {drafts.map((draft, i) => (
          <MaterialFields
            key={i}
            draft={draft}
            usage={t("quantity")}
            onChange={(next) => change(drafts.with(i, next))}
            remove={() => change(drafts.filter((_, idx) => idx !== i))}
          />
        ))}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Button
            type="button"
            size="3"
            variant="soft"
            disabled={drafts.length >= 100}
            onClick={() => change([...drafts, blankMaterial])}
          >
            {t("add")}
          </Button>
          <div className="flex flex-wrap items-center gap-3">
            <strong aria-live="polite" className="tabular-nums">
              {preview && money(preview.cents, locale)}
            </strong>
            <Button
              type="submit"
              size="3"
              disabled={saved || !drafts.length}
              loading={pending}
            >
              {t(saved ? "saved" : confirm ? "confirm" : "save")}
            </Button>
          </div>
        </div>
      </fieldset>
    </form>
  );
}

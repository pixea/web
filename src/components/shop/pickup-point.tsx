"use client";

import { useId, useMemo, useRef, useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/20/solid";
import { useTranslations } from "next-intl";
import type { Destination } from "@/shop/model";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";

function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/(\d{3}) (\d{2})\b/g, "$1$2");
}

export default function PickupPoint({
  locale,
  points,
  selected,
  onSelect,
}: {
  locale: Locales;
  points: Destination[];
  selected?: Destination;
  onSelect: (id: string) => void;
}) {
  const t = useTranslations("Checkout");
  const label = copy[locale].point;
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const [invalid, setInvalid] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const hint = useId();
  const indexed = useMemo(
    () => points.map((point) => ({ ...point, search: normalize(point.label) })),
    [points],
  );
  if (points.length <= 8)
    return (
      <label className="mt-4 grid gap-1.5 text-sm font-semibold">
        {label}
        <select
          className="input min-w-0 font-normal"
          name="point"
          required
          value={selected?.id ?? ""}
          onChange={(e) => onSelect(e.target.value)}
        >
          <option value="">{t("point")}</option>
          {points.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
      </label>
    );
  const words = normalize(query).trim().split(/\s+/);
  const results = indexed.filter((point) =>
    words.every((word) => point.search.includes(word)),
  );
  function select(id: string) {
    onSelect(id);
    setInvalid(false);
    requestAnimationFrame(() =>
      control.current?.querySelector<HTMLElement>("input,button")?.focus(),
    );
  }
  return (
    <div ref={control} className="mt-4">
      {selected ? (
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 [overflow-wrap:anywhere]">{selected.label}</p>
          <button
            type="button"
            className="text-link -mt-2.5 shrink-0"
            aria-label={t("changePoint")}
            onClick={() => select("")}
          >
            {t("edit")}
          </button>
        </div>
      ) : (
        <>
          <label className="grid gap-1.5 text-sm font-semibold">
            {label}
            <input
              type="search"
              autoComplete="off"
              className="input min-w-0 font-normal"
              placeholder={t("findPoint")}
              aria-invalid={invalid}
              aria-describedby={hint}
              value={query}
              required
              ref={(input) => {
                input?.setCustomValidity(t("point"));
              }}
              onInvalid={(event) => {
                event.preventDefault();
                setInvalid(true);
                if (
                  event.currentTarget.form?.querySelector(
                    ":invalid:not(fieldset)",
                  ) === event.currentTarget
                )
                  event.currentTarget.focus();
              }}
              onChange={(event) => {
                setQuery(event.target.value);
                setLimit(20);
                setInvalid(false);
              }}
              onKeyDown={(event) => {
                if (event.key !== "Enter" || event.nativeEvent.isComposing)
                  return;
                event.preventDefault();
                if (results.length === 1) select(results[0].id);
                else control.current?.querySelector("button")?.focus();
              }}
            />
          </label>
          <div
            id={hint}
            aria-live="polite"
            className="mt-2 text-sm text-[var(--muted)]"
          >
            {!results.length ? (
              t("noPoints")
            ) : invalid ? (
              <span className="text-[var(--danger)]">{t("point")}</span>
            ) : null}
          </div>
          <div className="grid max-h-56 divide-y divide-[var(--edge)] overflow-y-auto">
            {results.slice(0, limit).map((point) => (
              <button
                type="button"
                key={point.id}
                className="flex min-h-12 items-center justify-between gap-2 px-2 py-2 text-left [overflow-wrap:anywhere] hover:bg-[var(--surface)] focus-visible:-outline-offset-2"
                onClick={() => select(point.id)}
              >
                {point.label}
                <ChevronRightIcon className="size-5 shrink-0 text-[var(--link)]" />
              </button>
            ))}
            {results.length > limit && (
              <button
                type="button"
                className="text-link px-2"
                onClick={() => setLimit(limit + 20)}
              >
                {t("morePoints")}
              </button>
            )}
          </div>
        </>
      )}
    </div>
  );
}

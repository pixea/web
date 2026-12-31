"use client";

import { FieldLabel } from "@/components/field-label";
import { focusFirstInvalid } from "./field";
import { useId, useMemo, useRef, useState } from "react";
import { ChevronRightIcon } from "@heroicons/react/20/solid";
import { useTranslations } from "next-intl";
import type { Destination } from "@/shop/model";
import { copy } from "@/shop/copy";
import type { Locales } from "@/i18n/locales";

import { indexPoints, matchPoints } from "@/shop/locations";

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
  const order = useTranslations("Order");
  const label = copy[locale].point;
  const [editing, setEditing] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(20);
  const [invalid, setInvalid] = useState(false);
  const edit = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const hint = useId();
  const indexed = useMemo(() => indexPoints(points), [points]);
  if (points.length <= 8)
    return (
      <label className="mt-4 grid gap-1.5 text-sm font-semibold">
        <FieldLabel required>{label}</FieldLabel>
        <select
          className="input min-w-0 font-normal"
          name="point"
          required
          value={selected?.id ?? ""}
          aria-invalid={invalid}
          aria-describedby={invalid ? hint : undefined}
          onInvalid={(event) => {
            event.preventDefault();
            setInvalid(true);
            focusFirstInvalid(event.currentTarget);
          }}
          onChange={(e) => {
            setInvalid(false);
            onSelect(e.target.value);
          }}
        >
          <option value="">{t("point")}</option>
          {points.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
        </select>
        {invalid && (
          <span
            id={hint}
            role="alert"
            className="font-medium text-[var(--danger)]"
          >
            {t("point")}
          </span>
        )}
      </label>
    );
  const results = matchPoints(indexed, query);
  function close() {
    setEditing(false);
    setQuery("");
    setLimit(20);
    setInvalid(false);
    requestAnimationFrame(() => edit.current?.focus());
  }
  function select(id: string) {
    onSelect(id);
    close();
  }
  return (
    <div
      className="mt-4"
      onKeyDown={(event) => {
        if (
          editing &&
          event.key === "Escape" &&
          !event.nativeEvent.isComposing
        ) {
          event.preventDefault();
          close();
        }
      }}
    >
      {selected && (
        <div className="flex items-start justify-between gap-3">
          <p className="min-w-0 [overflow-wrap:anywhere]">{selected.label}</p>
          <button
            type="button"
            className="text-link -mt-2.5 shrink-0"
            ref={edit}
            aria-label={editing ? undefined : t("changePoint")}
            onClick={editing ? close : () => setEditing(true)}
          >
            {editing ? order("cancel") : t("edit")}
          </button>
        </div>
      )}
      {(!selected || editing) && (
        <>
          <label className="grid gap-1.5 text-sm font-semibold">
            <span className={selected ? "sr-only" : undefined}>
              <FieldLabel required>{label}</FieldLabel>
            </span>
            <input
              type="search"
              autoFocus={editing}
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
                focusFirstInvalid(event.currentTarget);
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
                else list.current?.querySelector("button")?.focus();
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
          <div
            ref={list}
            className="grid max-h-56 divide-y divide-[var(--edge)] overflow-y-auto"
          >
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

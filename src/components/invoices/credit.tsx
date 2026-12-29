"use client";

import { FieldLabel } from "@/components/field-label";
import { useState } from "react";
import { TextField } from "@radix-ui/themes";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import type { Allocation, Target } from "@/shop/invoices/allocation";

function amount(raw: string) {
  if (!/^\d{1,8}([.,]\d{1,2})?$/.test(raw)) return;
  const [major, minor = ""] = raw.split(/[.,]/);
  return Number(major) * 100 + Number(minor.padEnd(2, "0"));
}

function splitCredit(targets: Target[], values: number[]) {
  const split: Allocation = {
    version: 1,
    products: [],
    deliveryCents: 0,
    paymentCents: 0,
  };
  for (const [index, target] of targets.entries()) {
    const cents = values[index];
    if (cents === 0) continue;
    if (target.kind === "product") {
      split.products.push({
        itemId: target.itemId,
        productId: target.productId,
        cents,
      });
    } else if (target.kind === "delivery") split.deliveryCents = cents;
    else split.paymentCents = cents;
  }
  return split;
}

export function useCredit(targets: Target[], total: number, locale: Locales) {
  const [revised, setRevised] = useState("");
  const [manual, setManual] = useState(false);
  const [entries, setEntries] = useState<string[]>([]);
  const sk = locale === "sk";
  const updated = amount(revised.trim());
  const valid = updated !== undefined && updated < total;
  const reduction = valid ? total - updated : 0;
  const automatic =
    targets.length > 0 &&
    (targets.length === 1 ||
      (targets[0].kind === "product" &&
        targets[1].kind !== "product" &&
        reduction <= targets[0].cents));
  const split = manual || !automatic;
  const values = targets.map((_, index) => {
    if (!split) return index === 0 ? reduction : 0;
    const entry = entries[index]?.trim();
    return entry ? (amount(entry) ?? NaN) : 0;
  });
  const invalid = targets.some(
    (row, index) =>
      !Number.isFinite(values[index]) || values[index] > row.cents,
  );
  const left = reduction - values.reduce((sum, value) => sum + value, 0);
  const allocation =
    valid && !invalid && left === 0 ? splitCredit(targets, values) : undefined;
  let status = "";
  if (invalid)
    status = sk
      ? "Skontrolujte sumy pri položkách."
      : "Check the line amounts.";
  else if (left > 0)
    status =
      (sk ? "Zostáva rozdeliť " : "Left to allocate ") + money(left, locale);
  else if (left < 0)
    status = (sk ? "Navyše " : "Over by ") + money(-left, locale);

  const fields = (
    <>
      <label className="grid gap-1 text-sm font-medium">
        <FieldLabel required>
          {sk ? "Nová suma s DPH (€)" : "New total incl. VAT (€)"}
        </FieldLabel>
        <TextField.Root
          required
          size="3"
          name="revised"
          inputMode="decimal"
          maxLength={11}
          value={revised}
          onChange={(event) => setRevised(event.target.value)}
        />
      </label>
      {revised && !valid && (
        <p role="status" className="text-sm text-red-11">
          {sk ? "Zadajte nižšiu sumu." : "Enter a lower total."}
        </p>
      )}
      {valid && (
        <fieldset className="grid gap-2 text-sm">
          <legend className="mb-1 flex w-full items-center justify-between gap-2 font-semibold">
            <span>{sk ? "Zníženie s DPH" : "Credit incl. VAT"}</span>
            <span className="tabular-nums">{money(-reduction, locale)}</span>
          </legend>
          {!split ? (
            <div className="flex items-center justify-between gap-2">
              <span className="[overflow-wrap:anywhere]">
                {targets[0].label}
              </span>
              {targets.length > 1 && (
                <button
                  type="button"
                  className="min-h-11 cursor-pointer font-medium text-blue-11 hover:underline"
                  onClick={() => setManual(true)}
                >
                  {sk ? "Upraviť" : "Adjust"}
                </button>
              )}
            </div>
          ) : (
            <>
              {targets.map(({ label, cents }, index) => {
                const invalid =
                  !Number.isFinite(values[index]) || values[index] > cents;
                return (
                  <label
                    key={index}
                    className="grid grid-cols-[minmax(0,1fr)_6.5rem] items-center gap-2"
                  >
                    <span className="[overflow-wrap:anywhere]">
                      {label}
                      <span
                        className={
                          "block text-xs tabular-nums " +
                          (invalid ? "text-red-11" : "text-gray-11")
                        }
                      >
                        {sk ? "Najviac " : "Up to "}
                        {money(cents, locale)}
                      </span>
                    </span>
                    <TextField.Root
                      size="3"
                      inputMode="decimal"
                      maxLength={11}
                      name={"amount-" + index}
                      value={entries[index] ?? ""}
                      placeholder={sk ? "0,00" : "0.00"}
                      aria-invalid={invalid}
                      onChange={(event) => {
                        const next = entries.slice();
                        next[index] = event.target.value;
                        setEntries(next);
                        setManual(true);
                      }}
                    >
                      <TextField.Slot side="right">€</TextField.Slot>
                    </TextField.Root>
                  </label>
                );
              })}
              <p
                role="status"
                className={invalid || left < 0 ? "text-red-11" : "text-gray-11"}
              >
                {status}
              </p>
            </>
          )}
        </fieldset>
      )}
    </>
  );
  return { fields, updated, allocation };
}

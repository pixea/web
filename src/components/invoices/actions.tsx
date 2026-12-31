"use client";

import { FieldLabel } from "@/components/field-label";
import { useState, useTransition } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { confirmIssue, resend } from "@/shop/invoices/actions";
import { useCredit } from "./credit";
import type { Target } from "@/shop/invoices/allocation";
import type { Instruction } from "@/shop/invoices/model";
import { useToast } from "@/components/toast/toast";

type Context = { orderId: string; locale: Locales };

export function Resend({
  orderId,
  id,
  locale,
  structured,
}: Context & { id: string; structured?: boolean }) {
  const [pending, start] = useTransition();
  const [queued, setQueued] = useState<boolean>();
  const { show } = useToast();
  const sk = locale === "sk";
  if (queued) return null;
  return (
    <div className="flex items-center justify-between gap-2">
      <button
        className="min-h-11 cursor-pointer text-sm font-medium text-blue-11 hover:underline disabled:opacity-60"
        disabled={pending}
        onClick={() =>
          start(async () => {
            const ok = await resend(orderId, id, crypto.randomUUID()).catch(
              () => false,
            );
            setQueued(ok);
            show(
              ok
                ? {
                    type: "success",
                    message: sk
                      ? "Pridané na odoslanie"
                      : "Queued for delivery",
                  }
                : {
                    type: "error",
                    message: sk ? "Skúste znova" : "Try again",
                  },
            );
          })
        }
      >
        {structured
          ? sk
            ? "Poslať e-mail znova"
            : "Resend email"
          : sk
            ? "Poslať znova"
            : "Resend"}
      </button>
    </div>
  );
}

export function Issue({
  orderId,
  locale,
  revision,
  total,
  min,
  max,
  advance,
  structured,
  credit,
}: Context & {
  revision: number;
  total: number;
  min: string;
  max: string;
  advance: boolean;
  structured: boolean;
  credit?: {
    originalId: string;
    number: string;
    previousId: string;
    targets: Target[];
  };
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const sk = locale === "sk";
  const { fields, updated, allocation } = useCredit(
    credit?.targets ?? [],
    total,
    locale,
  );
  const title = credit
    ? sk
      ? "Znížiť sumu faktúry"
      : "Reduce invoice total"
    : advance
      ? sk
        ? "Vystaviť doklad k platbe"
        : "Issue advance invoice"
      : sk
        ? "Potvrdiť dodanie"
        : "Confirm supply";
  return (
    <details className="group">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-medium text-blue-11 hover:underline">
        {title}
        <ChevronDownIcon aria-hidden className="size-4 group-open:rotate-180" />
      </summary>
      <form
        className="grid gap-3 pt-1"
        onSubmit={(event) => {
          event.preventDefault();
          if (pending) return;
          const data = new FormData(event.currentTarget);
          let request: Instruction;
          if (credit) {
            if (updated === undefined || !allocation) return;
            request = {
              kind: "correction",
              originalId: credit.originalId,
              previousId: credit.previousId,
              total: updated,
              allocation,
              reason: String(data.get("reason")),
            };
          } else
            request = advance
              ? { kind: "advance" }
              : { kind: "supply", supplyDate: String(data.get("supplyDate")) };
          start(async () => {
            const result = await confirmIssue(
              orderId,
              revision,
              request,
              structured,
            ).catch(() => false);
            if (result === true) return setError("");
            if (result === "seller")
              return setError(
                sk
                  ? "Overte registráciu našej firmy vo Verteco."
                  : "Check our company’s registration in Verteco.",
              );
            if (result === "recipient")
              return setError(
                sk
                  ? "Overte DIČ a registráciu odberateľa v sieti Peppol."
                  : "Check the buyer’s tax ID and Peppol registration.",
              );
            if (result === "invalid")
              return setError(
                sk
                  ? "Verteco nepotvrdilo údaje faktúry."
                  : "Verteco could not validate the invoice.",
              );
            if (result === "unavailable")
              return setError(
                sk
                  ? "Verteco je nedostupné. Skúste to neskôr."
                  : "Verteco is unavailable. Try again later.",
              );
            setError(
              sk
                ? "Skontrolujte údaje a obnovte objednávku."
                : "Check the details and reload the order.",
            );
          });
        }}
      >
        {credit ? (
          <>
            <p className="text-sm">
              {credit.number} · {money(total, locale)}
            </p>
            {fields}
            <label className="grid gap-1 text-sm font-medium">
              <FieldLabel required>
                {sk ? "Dôvod opravy na doklade" : "Reason shown on the invoice"}
              </FieldLabel>
              <TextField.Root
                size="3"
                required
                name="reason"
                maxLength={160}
                pattern=".*\S.*"
              />
            </label>
            <p className="text-sm text-gray-11">
              {sk
                ? "Úhrada ostane bez zmeny. Peniaze sa nevrátia automaticky."
                : "The recorded payment stays unchanged. Refunds are separate."}
            </p>
          </>
        ) : (
          !advance && (
            <label className="grid gap-1 text-sm font-medium">
              <FieldLabel required>
                {sk ? "Dátum dodania" : "Supply date"}
              </FieldLabel>
              <TextField.Root
                size="3"
                type="date"
                name="supplyDate"
                min={min}
                max={max}
                required
              />
            </label>
          )
        )}
        {structured && !credit && (
          <p className="flex justify-between gap-2 text-sm tabular-nums">
            {advance
              ? sk
                ? "Prijatá platba"
                : "Advance received"
              : sk
                ? "Spolu s DPH"
                : "Total incl. VAT"}
            <strong>{money(total, locale)}</strong>
          </p>
        )}
        <Button
          size="3"
          type="submit"
          className="!h-auto !whitespace-normal py-2"
          loading={pending}
          disabled={!!credit && !allocation}
        >
          {structured
            ? sk
              ? "Vystaviť a poslať cez Verteco"
              : "Issue and send via Verteco"
            : credit
              ? sk
                ? "Vystaviť opravnú faktúru"
                : "Issue corrective invoice"
              : (sk ? "Vystaviť faktúru" : "Issue invoice") +
                " · " +
                money(total, locale)}
        </Button>
        {error && (
          <p role="alert" className="text-sm text-red-11">
            {error}
          </p>
        )}
      </form>
    </details>
  );
}

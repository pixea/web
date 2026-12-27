"use client";

import { useState, useTransition } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { confirmIssue, resend } from "@/shop/invoices/actions";
import { useCredit } from "./credit";
import type { Target } from "@/shop/invoices/allocation";
import type { Instruction } from "@/shop/invoices/model";

type Context = { orderId: string; locale: Locales };

export function Resend({ orderId, id, locale }: Context & { id: string }) {
  const [pending, start] = useTransition();
  const [queued, setQueued] = useState<boolean>();
  const sk = locale === "sk";
  return (
    <div className="flex items-center justify-between gap-2">
      {queued ? (
        <span role="status" className="text-sm text-green-11">
          {sk ? "Pridané na odoslanie" : "Queued for delivery"}
        </span>
      ) : (
        <button
          className="min-h-11 cursor-pointer text-sm font-medium text-blue-11 hover:underline disabled:opacity-60"
          disabled={pending}
          onClick={() =>
            start(async () =>
              setQueued(
                await resend(orderId, id, crypto.randomUUID()).catch(
                  () => false,
                ),
              ),
            )
          }
        >
          {sk ? "Poslať znova" : "Resend"}
        </button>
      )}
      {queued === false && (
        <span role="alert" className="text-sm text-red-11">
          {sk ? "Skúste znova" : "Try again"}
        </span>
      )}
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
  credit,
}: Context & {
  revision: number;
  total: number;
  min: string;
  max: string;
  advance: boolean;
  credit?: {
    originalId: string;
    number: string;
    previousId: string;
    targets: Target[];
  };
}) {
  const [pending, start] = useTransition();
  const [failed, setFailed] = useState(false);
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
          start(async () =>
            setFailed(
              !(await confirmIssue(orderId, revision, request).catch(
                () => false,
              )),
            ),
          );
        }}
      >
        {credit ? (
          <>
            <p className="text-sm">
              {credit.number} · {money(total, locale)}
            </p>
            {fields}
            <label className="grid gap-1 text-sm font-medium">
              {sk ? "Dôvod opravy na doklade" : "Reason shown on the invoice"}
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
              {sk ? "Dátum dodania" : "Supply date"}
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
        <Button
          size="3"
          type="submit"
          className="!h-auto !whitespace-normal py-2"
          loading={pending}
          disabled={!!credit && !allocation}
        >
          {credit
            ? sk
              ? "Vystaviť opravnú faktúru"
              : "Issue corrective invoice"
            : (sk ? "Vystaviť faktúru" : "Issue invoice") +
              " · " +
              money(total, locale)}
        </Button>
        {failed && (
          <p role="alert" className="text-sm text-red-11">
            {sk
              ? "Skontrolujte údaje a obnovte objednávku."
              : "Check the details and reload the order."}
          </p>
        )}
      </form>
    </details>
  );
}

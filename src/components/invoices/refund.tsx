"use client";

import { useState, useTransition } from "react";
import { Button, TextField } from "@radix-ui/themes";
import {
  ArrowUturnLeftIcon,
  ClockIcon,
  CheckCircleIcon,
  ExclamationTriangleIcon,
} from "@heroicons/react/24/outline";
import type { Locales } from "@/i18n/locales";
import { money } from "@/shop/copy";
import { changeRefund } from "@/shop/refunds/actions";
import type { Refund } from "@/shop/refunds/ledger";

export default function RefundForm({
  orderId,
  refund,
  locale,
}: {
  orderId: string;
  refund: Refund;
  locale: Locales;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const sk = locale === "sk";
  const { id, iban, beneficiary, creditId, status, cents, instruction } =
    refund;
  const amount = money(cents, locale);
  const title = sk ? "Vrátiť " + amount : "Refund " + amount;
  const run = (request: Parameters<typeof changeRefund>[1]) => {
    setError("");
    start(async () => {
      const result = await changeRefund(orderId, request).catch(
        () => "unknown",
      );
      if (result === "busy")
        setError(
          sk
            ? "Fio práve kontroluje platby. Skúste to o 30 sekúnd."
            : "Fio is checking payments. Try again in 30 seconds.",
        );
      if (result === "invalid")
        setError(
          request.action === "prepare"
            ? sk
              ? "Skontrolujte meno a IBAN účtu v oblasti SEPA."
              : "Check the name and SEPA IBAN."
            : sk
              ? "Overte stav platby a pripojenie k Fio."
              : "Check the payment and Fio connection.",
        );
      if (result === "unknown")
        setError(
          sk
            ? "Obnovte stránku a skontrolujte stav vo Fio."
            : "Refresh the page and check Fio.",
        );
    });
  };
  if (id && status !== "draft") {
    const Icon =
      status === "settled"
        ? CheckCircleIcon
        : status === "pending"
          ? ClockIcon
          : ExclamationTriangleIcon;
    const label =
      status === "pending"
        ? sk
          ? "Čaká na podpis vo Fio"
          : "Awaiting approval in Fio"
        : status === "settled"
          ? sk
            ? "Vrátené"
            : "Refunded"
          : sk
            ? "Skontrolujte platbu vo Fio"
            : "Check payment in Fio";
    return (
      <p role="status" className="flex items-start gap-2 text-sm">
        <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          {label} · {amount}
          {instruction && (
            <span className="block text-gray-11">
              {sk ? "Dávka" : "Batch"} {instruction}
            </span>
          )}
        </span>
      </p>
    );
  }
  const alert = error && (
    <p role="alert" className="text-sm text-red-11">
      {error}
    </p>
  );
  if (id)
    return (
      <div
        className="my-2 grid gap-3 rounded-3 border border-gray-6 bg-gray-2 p-4"
        data-refund=""
      >
        <strong className="flex items-center justify-between gap-2">
          {sk ? "Na vrátenie" : "To refund"}
          <span className="tabular-nums">{amount}</span>
        </strong>
        <div className="break-words">
          {beneficiary}
          <div className="mt-0.5 text-sm tabular-nums text-gray-11">
            {iban?.match(/.{1,4}/g)?.join(" ")}
          </div>
        </div>
        <p className="text-sm text-gray-11">
          {sk
            ? "Platbu ešte treba podpísať v aplikácii Fio."
            : "Sign the payment in the Fio app to release it."}
        </p>
        {alert}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="3"
            loading={pending}
            onClick={() => run({ action: "submit", id })}
          >
            {sk ? "Odoslať do Fio na podpis" : "Send to Fio for approval"}
          </Button>
          <button
            type="button"
            className="min-h-11 cursor-pointer px-2 text-blue-11 hover:underline"
            disabled={pending}
            onClick={() => run({ action: "discard", id })}
          >
            {sk ? "Zrušiť návrh" : "Discard draft"}
          </button>
        </div>
      </div>
    );
  return (
    <details data-refund="">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-medium text-blue-11 hover:underline">
        <ArrowUturnLeftIcon className="size-4" aria-hidden />
        {title}
      </summary>
      <form
        className="grid gap-3 pb-3 pt-1"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          run({
            action: "prepare",
            creditId,
            recipient: {
              iban: String(data.get("iban")),
              beneficiary: String(data.get("beneficiary")),
              verified: data.has("verified"),
            },
          });
        }}
      >
        <label className="grid gap-1 font-medium">
          {sk ? "Majiteľ účtu" : "Account holder"}
          <TextField.Root
            size="3"
            maxLength={35}
            name="beneficiary"
            required
            autoComplete="off"
          />
        </label>
        <label className="grid gap-1 font-medium">
          IBAN
          <TextField.Root
            name="iban"
            maxLength={50}
            size="3"
            required
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
          />
        </label>
        <label className="flex min-h-11 items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-blue-9"
            required
            name="verified"
          />
          {sk
            ? "Meno a IBAN som nezávisle overil priamo so zákazníkom."
            : "I independently verified the name and IBAN with the customer."}
        </label>
        {alert}
        <Button
          size="3"
          className="justify-self-start"
          variant="soft"
          type="submit"
          loading={pending}
        >
          {sk ? "Skontrolovať návrh" : "Review draft"}
        </Button>
      </form>
    </details>
  );
}

"use client";
import { FieldLabel } from "@/components/field-label";
import { useState, useTransition, useEffect } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { ChevronDownIcon } from "@heroicons/react/24/outline";
import { Link } from "@/i18n/navigation";
import { money } from "@/shop/copy";
import { findOrder, confirmLink } from "@/shop/transfer-actions";

export default function LinkPayment({
  id,
  version,
  sk,
}: {
  id: string;
  version: number;
  sk: boolean;
}) {
  const [order, setOrder] =
    useState<Awaited<ReturnType<typeof findOrder>>>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [ref, setRef] = useState("");

  useEffect(() => {
    if (!/^\d{10}$/.test(ref)) return;
    let active = true;
    findOrder(id, ref)
      .then((found) => {
        if (!active) return;
        setOrder(found);
        if (!found)
          setError(
            sk
              ? "Overte číslo, sumu a spôsob platby."
              : "Check the order number, amount and payment method.",
          );
      })
      .catch(() => {
        if (active)
          setError(
            sk
              ? "Objednávku sa nepodarilo načítať."
              : "Could not load the order.",
          );
      });
    return () => {
      active = false;
    };
  }, [ref, id, sk]);
  return (
    <details className="peer group mt-4 border-b border-gray-6 pb-3">
      <summary className="flex min-h-11 w-fit cursor-pointer list-none items-center gap-2 font-semibold text-blue-11 hover:underline">
        {sk ? "Priradiť k objednávke" : "Link to order"}
        <ChevronDownIcon className="size-4 group-open:rotate-180" aria-hidden />
      </summary>
      <div className="grid gap-3 pb-2">
        <label className="grid gap-1 font-medium">
          <FieldLabel required>
            {sk ? "Číslo objednávky" : "Order number"}
          </FieldLabel>
          <TextField.Root
            size="3"
            inputMode="numeric"
            name="reference"
            value={ref}
            autoComplete="off"
            disabled={pending}
            onChange={(e) => {
              const value = e.target.value.replace(/\s/g, "");
              if (!/^\d{0,10}$/.test(value) || value === ref) return;
              setError("");
              setOrder(null);
              setNote("");
              setRef(value);
            }}
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-11">
            {error}
          </p>
        )}
        {ref.length === 10 && !order && !error && (
          <p role="status" className="text-sm text-gray-11">
            {sk ? "Hľadám objednávku…" : "Looking up order…"}
          </p>
        )}
        {order && order.reference === ref && (
          <>
            <div className="grid gap-1">
              <div className="flex flex-wrap items-center justify-between gap-2 font-semibold tabular-nums">
                <Link
                  href={{ pathname: "/orders/[id]", params: { id: order.id } }}
                  target="_blank"
                  rel="noopener"
                  className="text-blue-11 underline underline-offset-2"
                >
                  {order.reference}
                </Link>
                <span>{money(order.total, sk ? "sk" : "en")}</span>
              </div>
              <p className="text-gray-11 [overflow-wrap:anywhere]">
                {order.email}
              </p>
            </div>

            <label className="grid gap-1 font-medium">
              {sk ? "Poznámka (nepovinné)" : "Note (optional)"}
              <TextField.Root
                size="3"
                name="note"
                autoComplete="off"
                disabled={pending}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                maxLength={500}
              />
            </label>
            <Button
              size="3"
              type="button"
              className="justify-self-start"
              loading={pending}
              onClick={() =>
                start(async () => {
                  const ok = await confirmLink(id, {
                    target: order,
                    note,
                    version,
                  }).catch(() => false);
                  if (!ok) {
                    setOrder(null);
                    setError(
                      sk
                        ? "Skontrolujte aktuálny stav objednávky."
                        : "Check the current order status.",
                    );
                  }
                })
              }
            >
              {sk ? "Priradiť a označiť ako uhradenú" : "Link and mark as paid"}
            </Button>
          </>
        )}
      </div>
    </details>
  );
}

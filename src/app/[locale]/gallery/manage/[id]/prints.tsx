"use client";

import { Dialog } from "@radix-ui/themes";
import { useState, useTransition } from "react";
import { Action } from "@/components/workspace-ui";
import { orderPrints } from "@/studios/selection-actions";
import { printLimit } from "@/studios/delivery";
import { plural } from "@/utils/plural";

export type Printable = {
  id: string;
  name: string;
  updated: string;
  min: number;
  max?: number;
  /** The lowest price of one piece for this photographer. */
  from: string | null;
};

/** Puts photos of the gallery into the photographer's own cart. */
export default function OrderPrints({
  id,
  revision,
  indexes,
  products,
  sk,
  kind = "main",
}: {
  id: string;
  revision: number;
  indexes: number[];
  products: Printable[];
  sk: boolean;
  kind?: "main" | "plain";
}) {
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();
  if (!products.length || !indexes.length) return null;
  const title = sk ? "Objednať tlač" : "Order prints";
  return (
    <Dialog.Root onOpenChange={() => setFailed(false)}>
      <Dialog.Trigger>
        <Action kind={kind} type="button">
          {title}
        </Action>
      </Dialog.Trigger>
      <Dialog.Content maxWidth="32rem">
        <Dialog.Title>{title}</Dialog.Title>
        <Dialog.Description>
          {sk
            ? `${plural(indexes.length, "fotku", "fotky", "fotiek")} vložíme do vášho košíka. Rozmer, počet kusov a orez nastavíte v ďalšom kroku.`
            : `We’ll put ${plural(indexes.length, "photo", "photos")} in your cart. You set the size, count and crop next.`}
        </Dialog.Description>
        <ul className="mt-4">
          {products.map((product) => {
            const limit = printLimit(indexes.length, product);
            return (
              <li
                key={product.id}
                className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] py-3"
              >
                <div className="min-w-0">
                  <strong className="font-semibold">{product.name}</strong>
                  <span className="block text-[0.9375rem] text-[var(--muted)]">
                    {limit
                      ? (sk ? "Počet fotiek: " : "Number of photos: ") +
                        (product.max === undefined
                          ? (sk ? "aspoň " : "at least ") + product.min
                          : product.min === product.max
                            ? product.min
                            : product.min + " – " + product.max)
                      : product.from &&
                        (sk ? "kus od " : "from ") +
                          product.from +
                          (sk ? "" : " each")}
                  </span>
                </div>
                <Action
                  type="button"
                  disabled={!!limit || pending}
                  aria-label={(sk ? "Vybrať " : "Choose ") + product.name}
                  onClick={() =>
                    start(async () => {
                      setFailed(false);
                      await orderPrints(
                        id,
                        revision,
                        indexes.join(","),
                        product.id,
                        product.updated,
                      );
                      setFailed(true);
                    })
                  }
                >
                  {sk ? "Vybrať" : "Choose"}
                </Action>
              </li>
            );
          })}
        </ul>
        {failed && (
          <p role="alert" className="text-[var(--danger)]">
            {sk
              ? "Ponuka alebo galéria sa zmenila. Obnovte stránku."
              : "The offer or gallery changed. Reload this page."}
          </p>
        )}
        <div className="mt-4 flex justify-end">
          <Dialog.Close>
            <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
          </Dialog.Close>
        </div>
      </Dialog.Content>
    </Dialog.Root>
  );
}

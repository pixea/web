"use client";

import { CheckIcon } from "@heroicons/react/24/outline";
import { TextField } from "@radix-ui/themes";
import { useState, useTransition, type ReactNode } from "react";
import { countsChanged } from "@/components/counts-changed";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { useRouter } from "@/i18n/navigation";
import {
  deliveredAction,
  handOverAction,
  packAction,
  undoDispatchAction,
  unpackAction,
} from "@/shop/dispatch-actions";

function useStep(sk: boolean) {
  const router = useRouter();
  const { show } = useToast();
  const [pending, start] = useTransition();
  /** Runs a step, then opens the page with a notice about these orders. */
  const run = (
    step: () => Promise<boolean | number>,
    done: string[] = [],
    failure?: string,
  ) =>
    start(async () => {
      const result = await step().catch(() => false);
      const complete =
        typeof result === "number" ? result === done.length : result;
      if (!complete)
        show({
          type: "error",
          message:
            failure ??
            (sk
              ? "Medzitým sa to zmenilo. Skontrolujte aktuálny stav."
              : "This has changed since. Check the current state."),
        });
      window.dispatchEvent(new Event(countsChanged));
      if (result)
        router.replace({
          pathname: "/orders/dispatch",
          query: done.length ? { done: done.join(",") } : {},
        });
      router.refresh();
    });
  return { pending, run };
}

type StepProps = {
  sk: boolean;
  kind?: "main" | "plain";
  className?: string;
  children: ReactNode;
};

export function HandOver({
  orders,
  sk,
  ...props
}: StepProps & { orders: string[] }) {
  const { pending, run } = useStep(sk);
  return (
    <Action
      type="button"
      {...props}
      loading={pending}
      onClick={() => run(() => handOverAction(orders), orders)}
    />
  );
}

export function Delivered({
  order,
  sk,
  ...props
}: StepProps & { order: string }) {
  const { pending, run } = useStep(sk);
  return (
    <Action
      type="button"
      {...props}
      loading={pending}
      onClick={() => run(() => deliveredAction(order), [order])}
    />
  );
}

export function Unpack({ order, sk, ...props }: StepProps & { order: string }) {
  const { pending, run } = useStep(sk);
  return (
    <Action
      type="button"
      {...props}
      loading={pending}
      onClick={() => run(() => unpackAction(order))}
    />
  );
}

export function UndoSent({
  orders,
  sk,
  ...props
}: StepProps & { orders: string[] }) {
  const { pending, run } = useStep(sk);
  return (
    <Action
      type="button"
      {...props}
      loading={pending}
      onClick={() =>
        run(async () => {
          const undone = await undoDispatchAction(orders);
          return undone === orders.length;
        })
      }
    />
  );
}

export type PackStep = { title: string; detail: string; done: string };

/** The steps of packing one order, in any order. The last one packs it. */
export function Pack({
  order,
  steps,
  tracking,
  actions,
  sk,
}: {
  order: string;
  steps: PackStep[];
  /** Staff type the number in when Pixea doesn't know it. */
  tracking: boolean;
  actions: ReactNode;
  sk: boolean;
}) {
  const { pending, run } = useStep(sk);
  const [checked, setChecked] = useState<number[]>([]);
  const [number, setNumber] = useState("");
  const next = steps.findIndex((_, index) => !checked.includes(index));
  const left = steps.length - checked.length;
  const pack = () =>
    run(
      () => packAction(order, number),
      [],
      sk
        ? "Objednávku sa nepodarilo označiť ako zabalenú. Skontrolujte jej stav a číslo zásielky."
        : "The order could not be marked as packed. Check its state and the parcel number.",
    );
  const toggle = (index: number) =>
    setChecked((now) =>
      now.includes(index) ? now.filter((i) => i !== index) : [...now, index],
    );
  return (
    <form
      className="grid gap-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (left > 1) toggle(next);
        else pack();
      }}
    >
      <ol className="grid gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map(({ title, detail }, index) => {
          const done = checked.includes(index);
          const current = index === next;
          return (
            <li key={index}>
              <button
                type="button"
                aria-pressed={done}
                aria-current={current ? "step" : undefined}
                onClick={() => toggle(index)}
                className={
                  "flex h-full min-h-16 w-full items-start gap-3 rounded-xl border-2 p-3 text-left " +
                  (done
                    ? "border-transparent bg-[color-mix(in_srgb,var(--ok)_14%,var(--page))]"
                    : current
                      ? "border-[var(--brand-yellow)] bg-[color-mix(in_srgb,var(--brand-yellow)_18%,var(--page))]"
                      : "border-[var(--line)] bg-[var(--page)]")
                }
              >
                <span
                  aria-hidden
                  className={
                    "grid size-8 shrink-0 place-items-center rounded-full font-bold " +
                    (done
                      ? "bg-[var(--ok)] text-[var(--page)]"
                      : current
                        ? "bg-[var(--brand-yellow)] text-black"
                        : "bg-[var(--surface)]")
                  }
                >
                  {done ? <CheckIcon className="size-4 stroke-2" /> : index + 1}
                </span>
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="block font-semibold">{title}</span>
                  <span className="block text-sm">{detail}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
      {tracking && (
        <label className="grid max-w-sm gap-1">
          <FieldLabel required={false}>
            {sk ? "Číslo zásielky" : "Parcel number"}
          </FieldLabel>
          <TextField.Root
            size="3"
            value={number}
            maxLength={40}
            autoComplete="off"
            onChange={(event) => setNumber(event.target.value)}
            // A scanner ends with Enter, which must not tick off a step.
            onKeyDown={(event) => {
              if (event.key === "Enter") event.preventDefault();
            }}
          />
          <span className="text-sm text-[var(--muted)]">
            {sk
              ? "Pošleme ho zákazníkovi v e-maile o odoslaní."
              : "The customer gets it in the email about dispatch."}
          </span>
        </label>
      )}
      <div className="flex flex-wrap justify-end gap-3">
        {actions}
        <Action kind="main" type="submit" loading={pending}>
          {left > 1 ? steps[next].done : sk ? "Zabalené" : "Packed"}
        </Action>
      </div>
    </form>
  );
}

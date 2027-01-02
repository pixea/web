"use client";

import { Action } from "@/components/workspace-ui";
import { AlertDialog, TextArea } from "@radix-ui/themes";
import { CheckIcon } from "@heroicons/react/24/outline";
import { useEffect, useEffectEvent, useState, useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import type { Held } from "@/shop/held-change";
import { retry, sendNow, undo, update } from "@/shop/production";
import { sequence, type Status } from "@/shop/sequence";

export default function StatusSwitcher({
  id,
  revision,
  current,
  options,
  latest,
  email,
  held,
  sends,
  blocked,
  locale,
}: {
  id: string;
  revision: number;
  current: Status;
  options: readonly Status[];
  latest: string | null;
  email: string;
  /** The email about the latest change, while it can still be taken back. */
  held?: Held;
  /** Test sites queue emails but never send them. */
  sends: boolean;
  /** Why the order cannot be marked delivered yet. */
  blocked?: string;
  locale: Locales;
}) {
  const sk = locale === "sk";
  const { status } = copy[locale];
  const { show } = useToast();
  const [target, setTarget] = useState<Status>();
  const [pending, start] = useTransition();
  const position = sequence.indexOf(current);

  // Whoever has the order open sends the email on time. Otherwise the regular
  // clean-up does within a few minutes.
  const send = useEffectEvent(() => void retry(id).catch(() => {}));
  const leaves = sends ? held?.leaves : undefined;
  useEffect(() => {
    if (!leaves) return;
    const timer = setTimeout(send, Math.max(0, leaves - Date.now()) + 1000);
    return () => clearTimeout(timer);
  }, [leaves]);

  function run(
    action: () => Promise<unknown>,
    done: string,
    failed = sk
      ? "Objednávka sa medzitým zmenila. Skontrolujte aktuálny stav."
      : "The order has changed since. Check its current status.",
  ) {
    start(async () => {
      const ok = await action().catch(() => false);
      show(
        ok
          ? { type: "success", message: done }
          : { type: "error", message: failed },
      );
    });
  }

  const time =
    held &&
    new Intl.DateTimeFormat(locale, {
      timeStyle: "short",
      timeZone: "Europe/Bratislava",
    }).format(held.leaves);

  return (
    <div className="grid gap-3">
      <h2 className="sr-only">{sk ? "Stav objednávky" : "Order status"}</h2>
      <ol className="grid gap-1 sm:grid-cols-5 sm:gap-3">
        {sequence.map((step, i) => {
          const done = i < position || current === "delivered";
          const active = step === current;
          const shape =
            "stage-step flex min-h-11 w-full items-center gap-2 text-left max-sm:pl-4 sm:min-h-14 sm:pt-2";
          const label = (
            <>
              {done && (
                <CheckIcon
                  aria-hidden
                  className="size-4 shrink-0 stroke-2 text-[var(--ok)]"
                />
              )}
              {step === "prepared"
                ? sk
                  ? "Pripravená"
                  : "Ready"
                : status[step]}
            </>
          );
          return (
            <li
              key={step}
              data-stage={step}
              data-reached={done || active || undefined}
              aria-current={active ? "step" : undefined}
            >
              {!active && options.includes(step) ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => setTarget(step)}
                  className={
                    shape +
                    " font-medium text-[var(--link)] hover:underline disabled:opacity-60"
                  }
                >
                  {label}
                </button>
              ) : (
                <span
                  className={`${shape} ${active ? "font-bold" : "text-[var(--muted)]"}`}
                >
                  {label}
                </span>
              )}
            </li>
          );
        })}
      </ol>
      {blocked && <p className="text-sm text-[var(--muted)]">{blocked}</p>}
      {held && (
        <div
          role="status"
          data-tone="task"
          className="card !rounded-xl !p-3 text-[0.9375rem] md:!flex md:items-center md:justify-between"
        >
          <p>
            {sends
              ? sk
                ? `Zákazníkovi pošleme e-mail o ${time}. Dovtedy môžete zmenu vrátiť.`
                : `We’ll email the customer at ${time}. Until then you can undo the change.`
              : sk
                ? "Zmenu môžete vrátiť. Testovací web e-maily neposiela."
                : "You can undo the change. This test site doesn’t send emails."}
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <Action
              type="button"
              disabled={pending}
              onClick={() =>
                run(
                  () => undo(id, held.id),
                  (sk ? "Stav je znova: " : "Status is back to: ") +
                    status[held.previous],
                  sk
                    ? "Zmena sa už nedá vrátiť, e-mail medzitým odišiel."
                    : "It’s too late to undo, the email has already left.",
                )
              }
            >
              {sk ? "Vrátiť späť" : "Undo"}
            </Action>
            {sends && (
              <Action
                type="button"
                disabled={pending}
                onClick={() =>
                  run(
                    async () => (await sendNow(id)) === "sent",
                    sk ? "E-mail odoslaný." : "Email sent.",
                    sk
                      ? "E-mail sa nepodarilo odoslať. Nájdete ho medzi čakajúcimi."
                      : "Couldn’t send the email. It stays in the queue.",
                  )
                }
              >
                {sk ? "Odoslať hneď" : "Send now"}
              </Action>
            )}
          </div>
        </div>
      )}
      <AlertDialog.Root
        open={!!target}
        onOpenChange={(open) => !open && setTarget(undefined)}
      >
        <AlertDialog.Content maxWidth="440px">
          <AlertDialog.Title>
            {target &&
              (sk
                ? `Zmeniť stav na „${status[target]}“?`
                : `Change status to “${status[target]}”?`)}
          </AlertDialog.Title>
          <AlertDialog.Description>
            {sends
              ? sk
                ? `O zmene pošleme e-mail na ${email} o 5 minút. Dovtedy ju môžete vrátiť.`
                : `We’ll email ${email} about it in 5 minutes. You can undo the change until then.`
              : sk
                ? "Testovací web e-maily neposiela, zákazník nič nedostane."
                : "This test site doesn’t send emails, so the customer gets nothing."}
          </AlertDialog.Description>
          <form
            className="mt-4 grid gap-5"
            onSubmit={(event) => {
              event.preventDefault();
              if (!target) return;
              const form = new FormData(event.currentTarget);
              form.set("status", target);
              setTarget(undefined);
              run(
                () => update(id, revision, latest, form),
                (sk ? "Nový stav: " : "New status: ") + status[target],
              );
            }}
          >
            <label className="grid gap-1.5 text-sm font-medium">
              {sk
                ? "Pridať správu do e-mailu (nepovinné)"
                : "Add a message to the email (optional)"}
              <TextArea size="3" rows={3} name="note" maxLength={2000} />
            </label>
            <div className="flex flex-wrap justify-end gap-3">
              <AlertDialog.Cancel>
                <Action type="button">{sk ? "Zrušiť" : "Cancel"}</Action>
              </AlertDialog.Cancel>
              <Action kind="main" type="submit">
                {sk ? "Zmeniť stav" : "Change status"}
              </Action>
            </div>
          </form>
        </AlertDialog.Content>
      </AlertDialog.Root>
    </div>
  );
}

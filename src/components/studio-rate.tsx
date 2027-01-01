"use client";
import { useActionState, useState } from "react";
import { BanknotesIcon, GiftIcon } from "@heroicons/react/24/outline";
import { saveStudioRate, chooseStudioMode } from "@/studios/rate-actions";
import { maximumRate } from "@/studios/rate-limit";
import type { Rate, StudioMode } from "@/shop/studio-pricing";
import { money } from "@/shop/copy";

export default function StudioRate({
  owner,
  rate,
  sk,
}: {
  owner?: string;
  rate: Rate | null;
  sk: boolean;
}) {
  const admin = !!owner;
  const [percent, setPercent] = useState(String(rate?.percent ?? 0));
  const [mode, setMode] = useState<StudioMode>(rate?.mode ?? "margin");
  const [status, submit, pending] = useActionState(
    admin ? saveStudioRate : chooseStudioMode,
    "idle",
  );
  const value = Number(percent);
  const valid =
    percent !== "" &&
    Number.isInteger(value) &&
    value >= 0 &&
    value <= maximumRate;
  const changed = admin ? value !== (rate?.percent ?? 0) : mode !== rate?.mode;
  const client = mode === "client";
  const currency = (n: number) => money(n, sk ? "sk" : "en");
  return (
    <form
      className="my-6 grid max-w-3xl gap-4 rounded-2xl border border-gray-6 bg-gray-2 p-5 sm:p-6"
      action={submit}
    >
      <input type="hidden" name="revision" value={rate?.revision ?? ""} />
      <div className="flex items-start justify-between gap-3">
        <h2 className="text-xl font-semibold">
          {admin
            ? sk
              ? "Podiel fotografa"
              : "Photographer share"
            : sk
              ? "Váš podiel z tlače"
              : "Your share of print sales"}
        </h2>
        <span className="shrink-0 rounded-full bg-blue-3 px-3 py-1 text-sm font-semibold text-blue-11">
          {rate ? rate.percent + " %" : sk ? "Vypnuté" : "Off"}
        </span>
      </div>
      {admin ? (
        <>
          <input type="hidden" name="owner" value={owner} />
          <p className="text-sm text-gray-11">
            {sk
              ? "Fotograf si môže podiel nechať ako maržu alebo ho celý poskytnúť klientom ako zľavu. Nový podiel začína ako marža."
              : "The photographer can keep the full share as margin or pass it on to clients. A new share starts as margin."}
          </p>
          <label className="grid gap-1 font-medium">
            {sk ? "Podiel z tlače (%)" : "Share of print sales (%)"}
            <input
              className="input w-32 rounded-lg border border-gray-7 bg-gray-1 px-3 py-2"
              name="percent"
              type="number"
              min={0}
              max={maximumRate}
              required
              value={percent}
              onChange={(e) => setPercent(e.target.value)}
            />
            <span className="text-sm font-normal text-gray-11">
              {sk
                ? "Zadajte celé percento do " +
                  maximumRate +
                  ". Nula podiel vypne."
                : "Enter a whole percentage up to " +
                  maximumRate +
                  ". Enter 0 to turn it off."}
            </span>
          </label>
          {rate && (
            <p className="text-sm">
              {sk ? "Aktuálna voľba fotografa · " : "Photographer’s choice · "}
              {client
                ? sk
                  ? "Zľava pre klienta"
                  : "Client discount"
                : sk
                  ? "Marža"
                  : "Margin"}
            </p>
          )}
        </>
      ) : (
        <fieldset className="grid gap-3 sm:grid-cols-2">
          <legend className="mb-3">
            {sk
              ? "Ako chcete využiť svoj podiel vo všetkých galériách?"
              : "How would you like to use your share across all galleries?"}
          </legend>
          {(["margin", "client"] as const).map((choice) => {
            const keep = choice === "margin";
            const Icon = keep ? BanknotesIcon : GiftIcon;
            return (
              <label
                key={choice}
                className={
                  "cursor-pointer rounded-xl border p-4 " +
                  (choice === mode
                    ? "border-blue-9 bg-blue-2"
                    : "border-gray-6 bg-gray-1")
                }
              >
                <span className="flex items-center justify-between">
                  <Icon className="size-6 text-blue-11" />
                  <input
                    type="radio"
                    name="mode"
                    value={choice}
                    checked={mode === choice}
                    onChange={() => setMode(choice)}
                    aria-label={
                      keep
                        ? sk
                          ? "Ponechať ako maržu"
                          : "Keep as margin"
                        : sk
                          ? "Dať klientom zľavu"
                          : "Give clients a discount"
                    }
                  />
                </span>
                <strong className="mt-4 block">
                  {keep
                    ? sk
                      ? "Ponechať ako maržu"
                      : "Keep as margin"
                    : sk
                      ? "Dať klientom zľavu"
                      : "Give clients a discount"}
                </strong>
                <span className="mt-1 block text-sm text-gray-11">
                  {keep
                    ? sk
                      ? "Klient platí plnú cenu. Vašu maržu evidujeme pri objednávke."
                      : "Clients pay full price. Your margin is recorded with each order."
                    : sk
                      ? "Klientom odpočítame celý podiel. Zľava sa zobrazí v galérii aj v správe s odkazom."
                      : "Clients save the full amount. The discount appears in the gallery and invitation."}
                </span>
              </label>
            );
          })}
        </fieldset>
      )}
      {valid && value > 0 && (
        <div className="rounded-xl bg-gray-3 p-4">
          <p className="mb-2 text-sm text-gray-11">
            {sk ? "Príklad pri tlači za " : "Example for a print order of "}
            {currency(5000)}
          </p>
          <dl className="grid grid-cols-[1fr_auto] gap-1 tabular-nums">
            <dt>{sk ? "Klient zaplatí" : "Client pays"}</dt>
            <dd className="text-right font-bold">
              {currency(5000 - (client ? 50 * value : 0))}
            </dd>
            <dt>{sk ? "Marža fotografa" : "Photographer margin"}</dt>
            <dd className="text-right font-bold">
              {currency(client ? 0 : 50 * value)}
            </dd>
          </dl>
        </div>
      )}
      <p className="text-sm text-gray-11">
        {sk
          ? "Platí len pre tlač z vašich galérií. Doprava a platobné poplatky sa nezapočítavajú. Podiel sa nekombinuje s inými zľavami."
          : "Only gallery print items qualify. Delivery and payment fees are excluded. This share cannot be combined with other discounts."}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        <button
          className="btn btn-main"
          disabled={pending || !changed || !valid}
        >
          {pending
            ? sk
              ? "Ukladám…"
              : "Saving…"
            : admin
              ? sk
                ? "Uložiť podiel"
                : "Save share"
              : sk
                ? "Uložiť voľbu"
                : "Save choice"}
        </button>
        <span role="status" className="text-sm">
          {status === "changed" || status === "invalid"
            ? sk
              ? "Údaje sa zmenili. Obnovte stránku."
              : "Details changed. Reload this page."
            : status === "saved" && !changed
              ? sk
                ? "Uložené"
                : "Saved"
              : ""}
        </span>
      </div>
    </form>
  );
}

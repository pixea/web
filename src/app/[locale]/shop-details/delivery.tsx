"use client";
import { useActionState } from "react";
import { saveDelivery } from "@/shop/settings/delivery";
import type { defaults } from "@/shop/current-shipping";

export default function DeliveryForm({
  settings,
  sk,
}: {
  settings: typeof defaults;
  sk: boolean;
}) {
  const [status, submit, pending] = useActionState(saveDelivery, "");
  return (
    <form action={submit} className="panel my-8 grid gap-4">
      <h2 className="text-xl font-bold">
        {sk ? "Doprava na Slovensku" : "Delivery in Slovakia"}
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {(["packeta", "dpd", "cod"] as const).map((field) => (
          <label key={field} className="grid gap-1 font-semibold">
            {
              {
                packeta: "Packeta",
                dpd: "DPD",
                cod: sk ? "Dobierka" : "Cash on delivery",
              }[field]
            }{" "}
            (€)
            <input
              className="input font-normal"
              required
              name={field}
              inputMode="decimal"
              defaultValue={(settings[field] / 100).toFixed(2)}
            />
          </label>
        ))}
      </div>
      <label className="grid gap-1 font-semibold">
        {sk ? "Osobný odber zdarma" : "Free local pickup"}
        <span className="text-sm font-normal">
          {sk
            ? "Každé miesto uveďte na samostatný riadok aj s adresou. Pre individuálne odovzdanie ponechajte možnosť „Po dohode“."
            : "Enter one location and address per line. Keep “Po dohode” for individual arrangements."}
        </span>
        <textarea
          className="input h-auto font-normal"
          required
          rows={4}
          name="locations"
          defaultValue={settings.locations.join("\n")}
        />
      </label>
      <div className="flex items-center gap-3">
        <button
          className="rounded-3 bg-blue-9 px-4 py-2 font-semibold text-white"
          disabled={pending}
        >
          {sk ? "Uložiť dopravu" : "Save delivery"}
        </button>
        <span role="status">
          {status === "saved"
            ? sk
              ? "Uložené"
              : "Saved"
            : status
              ? sk
                ? "Skontrolujte ceny a zoznam miest. Každé miesto uveďte iba raz."
                : "Check prices and enter each location once."
              : ""}
        </span>
      </div>
    </form>
  );
}

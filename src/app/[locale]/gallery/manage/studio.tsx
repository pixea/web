"use client";
import { useActionState } from "react";
import { Button, TextField } from "@radix-ui/themes";
import { saveStudio } from "./brand";

export default function Studio({
  sk,
  slug,
  root,
  name,
  accent,
  logo,
}: {
  sk: boolean;
  slug: string | null;
  root: string;
  name: string | null;
  accent: string | null;
  logo: boolean;
}) {
  const [status, submit, pending] = useActionState(saveStudio, "");
  return (
    <details className="mt-8 border-t border-gray-6 pt-5">
      <summary className="cursor-pointer text-blue-11">
        {sk ? "Nastavenia štúdia" : "Studio settings"}
      </summary>
      <form action={submit} className="grid gap-4 mt-4">
        <label className="grid gap-1 min-w-0">
          {sk ? "Názov štúdia" : "Studio name"}
          <TextField.Root
            name="name"
            required
            maxLength={60}
            defaultValue={name ?? ""}
          />
        </label>
        {slug ? (
          <p className="break-words">
            {slug}.{root}
          </p>
        ) : (
          <label className="grid gap-1 min-w-0">
            {sk
              ? "Verejná adresa štúdia (nepovinné)"
              : "Public studio address (optional)"}
            <TextField.Root name="slug" minLength={3} maxLength={30}>
              <TextField.Slot side="right">.{root}</TextField.Slot>
            </TextField.Root>
            <span className="text-sm text-gray-11">
              {sk
                ? "Adresa je trvalá. Návštevníci uvidia názov a logo štúdia. Galérie ostanú súkromné."
                : "This address is permanent. Visitors will see your studio name and logo. Galleries stay private."}
            </span>
          </label>
        )}
        <label className="flex items-center gap-2">
          <input
            type="color"
            name="accent"
            defaultValue={accent ?? "#224db9"}
          />
          {sk ? "Farba štúdia" : "Accent colour"}
        </label>
        <label className="grid gap-2 min-w-0">
          Logo · PNG, JPEG · 500 kB
          <input
            className="min-w-0 w-full file:mr-3 file:cursor-pointer file:rounded-2 file:border-none file:bg-blue-3 file:text-blue-11 file:px-3 file:py-2"
            type="file"
            name="logo"
            accept="image/png,image/jpeg"
          />
        </label>
        {logo && (
          <label>
            <input type="checkbox" name="remove" />{" "}
            {sk ? "Odobrať logo" : "Remove logo"}
          </label>
        )}
        <Button loading={pending} className="justify-self-start">
          {sk ? "Uložiť" : "Save"}
        </Button>
        {!!status && (
          <p role="status">
            {status === "saved"
              ? sk
                ? "Uložené"
                : "Saved"
              : status === "taken"
                ? sk
                  ? "Zvoľte inú adresu štúdia."
                  : "Choose a different studio address."
                : status === "logo"
                  ? sk
                    ? "Skontrolujte veľkosť a formát loga."
                    : "Check the size and format of the logo."
                  : sk
                    ? "Skontrolujte zadané údaje."
                    : "Check the details and retry."}
          </p>
        )}
      </form>
    </details>
  );
}

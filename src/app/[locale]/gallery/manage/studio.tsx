"use client";
import { Action } from "@/components/workspace-ui";
import { FieldLabel } from "@/components/field-label";
import { useActionState, useState } from "react";
import { TextField } from "@radix-ui/themes";
import { useToastAfter } from "@/components/toast/toast";
import { saveStudio } from "@/studios/brand";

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
  const [studio, setStudio] = useState(name ?? "");
  const [address, setAddress] = useState("");
  const [colour, setColour] = useState(accent ?? "#224db9");
  useToastAfter(pending, () => {
    if (!status) return null;
    if (status === "saved")
      return { type: "success", message: sk ? "Uložené" : "Saved" };
    return {
      type: "error",
      message:
        status === "taken"
          ? sk
            ? "Zvoľte inú adresu štúdia."
            : "Choose a different studio address."
          : status === "logo"
            ? sk
              ? "Skontrolujte veľkosť a formát loga."
              : "Check the size and format of the logo."
            : sk
              ? "Skontrolujte zadané údaje."
              : "Check the details and retry.",
    };
  });
  return (
    <details className="card my-8 !block">
      <summary className="cursor-pointer text-xl font-bold hover:text-[var(--link)]">
        {sk ? "Nastavenia štúdia" : "Studio settings"}
      </summary>
      <form action={submit} className="grid gap-4 mt-4">
        <label className="grid gap-1 min-w-0">
          <FieldLabel required>
            {sk ? "Názov štúdia" : "Studio name"}
          </FieldLabel>
          <TextField.Root
            name="name"
            required
            maxLength={60}
            value={studio}
            onChange={(event) => setStudio(event.target.value)}
          />
        </label>
        {slug ? (
          <a
            className="justify-self-start break-all text-blue-11 hover:underline"
            href={`//${slug}.${root}/${sk ? "sk" : "en"}`}
          >
            {slug}.{root} →
          </a>
        ) : (
          <label className="grid gap-1 min-w-0">
            {sk
              ? "Verejná adresa štúdia (nepovinné)"
              : "Public studio address (optional)"}
            <TextField.Root
              name="slug"
              minLength={3}
              maxLength={30}
              value={address}
              onChange={(event) => setAddress(event.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
            >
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
            value={colour}
            onChange={(event) => setColour(event.target.value)}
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
        <Action kind="main" loading={pending} className="justify-self-end">
          {sk ? "Uložiť" : "Save"}
        </Action>
      </form>
    </details>
  );
}

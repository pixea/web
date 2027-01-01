"use client";

import { useState, useTransition } from "react";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { editDetails } from "@/studios/selection-actions";

type Value = { client: string; allowDownload: boolean; allowPrint: boolean };

/** Who the gallery is for and what they can do in it. */
export default function Details({
  id,
  value,
  sk,
}: {
  id: string;
  value: Value;
  sk: boolean;
}) {
  const { show } = useToast();
  const [draft, setDraft] = useState(value);
  const [pending, start] = useTransition();
  const options = [
    [
      "allowDownload",
      sk ? "Stiahnuť originály" : "Download originals",
      sk
        ? "Bez toho klient uvidí iba náhľady a môže poslať výber."
        : "Without this, clients only see previews and can send a selection.",
    ],
    [
      "allowPrint",
      sk ? "Objednať tlač v Pixea" : "Order prints from Pixea",
      sk
        ? "Klient platí bežnú cenu priamo nám."
        : "The client pays us the regular price.",
    ],
  ] as const;
  return (
    <form
      className="card"
      id="details"
      onSubmit={(event) => {
        event.preventDefault();
        start(async () => {
          const saved = await editDetails(id, draft).catch(() => false);
          show(
            saved
              ? { type: "success", message: sk ? "Uložené" : "Saved" }
              : {
                  type: "error",
                  message: sk
                    ? "Nepodarilo sa uložiť. Obnovte stránku."
                    : "Not saved. Reload the page.",
                },
          );
        });
      }}
    >
      <h2>{sk ? "Čo môže klient" : "What the client can do"}</h2>
      <label className="grid gap-1.5 font-medium">
        <FieldLabel required={false}>{sk ? "Klient" : "Client"}</FieldLabel>
        <input
          className="input font-normal"
          name="client"
          autoComplete="off"
          maxLength={100}
          value={draft.client}
          onChange={({ target }) =>
            setDraft({ ...draft, client: target.value })
          }
        />
      </label>
      {options.map(([key, label, hint]) => (
        <label key={key} className="flex cursor-pointer items-start gap-3">
          <input
            type="checkbox"
            className="mt-0.5 size-5 shrink-0 accent-[var(--action)]"
            aria-label={label}
            checked={draft[key]}
            onChange={({ target }) =>
              setDraft({ ...draft, [key]: target.checked })
            }
          />
          <span>
            <span className="block font-medium">{label}</span>
            <span className="text-sm text-[var(--muted)]">{hint}</span>
          </span>
        </label>
      ))}
      <div className="flex justify-end">
        <Action kind="main" type="submit" disabled={pending}>
          {sk ? "Uložiť" : "Save"}
        </Action>
      </div>
    </form>
  );
}

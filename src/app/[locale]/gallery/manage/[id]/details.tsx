"use client";

import { useState, useTransition, type ReactNode } from "react";
import { FieldLabel } from "@/components/field-label";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import { editDetails } from "@/studios/selection-actions";
import { plural } from "@/utils/plural";
import { markPreviews } from "@/studios/watermark";

type Value = {
  client: string;
  clientEmail: string;
  remind: boolean;
  agreed: number | null;
  note: string;
  allowDownload: boolean;
  allowPrint: boolean;
  watermark: boolean;
};

function useSave(id: string, sk: boolean) {
  const { show } = useToast();
  return async (draft: Parameters<typeof editDetails>[1]) => {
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
    return saved;
  };
}

function Choice({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 has-[:disabled]:cursor-default has-[:disabled]:opacity-60">
      <input
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 accent-[var(--action)]"
        aria-label={label}
        checked={checked}
        disabled={disabled}
        onChange={({ target }) => onChange(target.checked)}
      />
      <span>
        <span className="block font-medium">{label}</span>
        <span className="text-sm text-[var(--muted)]">{hint}</span>
      </span>
    </label>
  );
}

/** Who the gallery is for. */
export function Client({
  id,
  value,
  sk,
}: {
  id: string;
  value: Value;
  sk: boolean;
}) {
  const save = useSave(id, sk);
  const [draft, setDraft] = useState(value);
  const [pending, start] = useTransition();
  return (
    <form
      className="card"
      id="details"
      onSubmit={(event) => {
        event.preventDefault();
        const { client, clientEmail, remind, agreed, note } = draft;
        start(async () => {
          await save({
            client,
            clientEmail: clientEmail.trim(),
            remind: remind && !!clientEmail.trim(),
            agreed,
            note,
            allowDownload: value.allowDownload,
            allowPrint: value.allowPrint,
          });
        });
      }}
    >
      <h2>{sk ? "Pre koho je" : "Who it is for"}</h2>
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
      <label className="grid gap-1.5 font-medium">
        <FieldLabel required={false}>
          {sk ? "E-mail klienta" : "Client’s email"}
        </FieldLabel>
        <input
          className="input font-normal"
          name="clientEmail"
          type="email"
          autoComplete="off"
          maxLength={254}
          value={draft.clientEmail}
          onChange={({ target }) =>
            setDraft({ ...draft, clientEmail: target.value })
          }
        />
      </label>
      <Choice
        label={
          sk ? "Pripomenúť týždeň pred koncom" : "Remind a week before the end"
        }
        hint={
          sk
            ? "Klient dostane jeden e-mail s odkazom, ak si dovtedy fotky nestiahne."
            : "The client gets one email with the link unless the photos are downloaded by then."
        }
        checked={draft.remind && !!draft.clientEmail.trim()}
        disabled={!draft.clientEmail.trim()}
        onChange={(remind) => setDraft({ ...draft, remind })}
      />
      <label className="grid gap-1.5 font-medium">
        <FieldLabel required={false}>
          {sk ? "Koľko fotiek má vybrať" : "How many photos to pick"}
        </FieldLabel>
        <input
          className="input !w-28 font-normal"
          name="agreed"
          type="number"
          min={1}
          max={500}
          value={draft.agreed ?? ""}
          onChange={({ target }) =>
            setDraft({
              ...draft,
              agreed: target.value ? Number(target.value) : null,
            })
          }
        />
      </label>
      <label className="grid gap-1.5 font-medium">
        <FieldLabel required={false}>
          {sk ? "Poznámka iba pre vás" : "Note only you can see"}
        </FieldLabel>
        <textarea
          className="input min-h-20 font-normal"
          name="note"
          maxLength={1000}
          value={draft.note}
          onChange={({ target }) => setDraft({ ...draft, note: target.value })}
        />
      </label>
      <div className="flex justify-end">
        <Action kind="main" type="submit" disabled={pending}>
          {sk ? "Uložiť" : "Save"}
        </Action>
      </div>
    </form>
  );
}

/** What the client can do with the photos. */
export function Permissions({
  id,
  value,
  photos,
  unmarked,
  studio,
  hasPassword,
  sk,
}: {
  id: string;
  value: Value;
  photos: string[];
  /** Photos clients can't see yet, because their mark is missing. */
  unmarked: string[];
  /** Written across the previews. */
  studio: string;
  hasPassword: boolean;
  sk: boolean;
}) {
  const { show } = useToast();
  const save = useSave(id, sk);
  const [draft, setDraft] = useState(value);
  const [password, setPassword] = useState("");
  const [locked, setLocked] = useState(hasPassword);
  const [done, setDone] = useState<number>();
  const [pending, start] = useTransition();
  const todo = value.watermark ? unmarked : photos;
  return (
    <form
      className="card"
      id="permissions"
      onSubmit={(event) => {
        event.preventDefault();
        const { allowDownload, allowPrint, watermark } = draft;
        start(async () => {
          // Marked previews exist before clients start being sent to them.
          if (watermark && todo.length) {
            setDone(0);
            const failed = await markPreviews(id, todo, studio, setDone);
            setDone(undefined);
            if (failed) {
              show({
                type: "error",
                message: sk
                  ? "Nápis sa nepodarilo pridať na všetky fotky. Skúste to znova."
                  : "Some previews couldn’t be marked. Try again.",
              });
              return;
            }
          }
          const saved = await save({
            client: value.client,
            allowDownload,
            allowPrint,
            watermark,
            password: locked ? password.trim() || undefined : "",
          });
          if (saved) setPassword("");
        });
      }}
    >
      <h2>{sk ? "Čo môže klient" : "What the client can do"}</h2>
      <Choice
        label={sk ? "Stiahnuť originály" : "Download originals"}
        hint={
          sk
            ? "Bez toho klient uvidí iba náhľady a môže poslať výber."
            : "Without this, clients only see previews and can send a selection."
        }
        checked={draft.allowDownload && !draft.watermark}
        disabled={draft.watermark}
        onChange={(allowDownload) => setDraft({ ...draft, allowDownload })}
      />
      <Choice
        label={sk ? "Objednať tlač v Pixea" : "Order prints from Pixea"}
        hint={
          sk
            ? "Klient platí bežnú cenu priamo nám."
            : "The client pays us the regular price."
        }
        checked={draft.allowPrint && !draft.watermark}
        disabled={draft.watermark}
        onChange={(allowPrint) => setDraft({ ...draft, allowPrint })}
      />
      <Choice
        label={sk ? "Názov štúdia cez náhľady" : "Studio name across previews"}
        hint={
          sk
            ? "Na výber pred úpravou. Kým je zapnutý, klient fotky nestiahne ani neobjedná tlač."
            : "For choosing before you edit. While it’s on, clients can’t download or order prints."
        }
        checked={draft.watermark}
        onChange={(watermark) => setDraft({ ...draft, watermark })}
      />
      <Choice
        label={sk ? "Chrániť heslom" : "Ask for a password"}
        hint={
          sk
            ? "Klient ho zadá raz v každom prehliadači. Pošlite mu ho inak ako odkaz."
            : "Typed once in each browser. Send it separately from the link."
        }
        checked={locked}
        onChange={setLocked}
      />
      {locked && (
        <label className="grid gap-1.5 font-medium">
          <FieldLabel required={!hasPassword}>
            {hasPassword
              ? sk
                ? "Nové heslo"
                : "New password"
              : sk
                ? "Heslo"
                : "Password"}
          </FieldLabel>
          <input
            className="input font-normal"
            name="password"
            autoComplete="off"
            minLength={4}
            maxLength={60}
            required={!hasPassword}
            value={password}
            onChange={({ target }) => setPassword(target.value)}
          />
          {hasPassword && (
            <span className="text-sm font-normal text-[var(--muted)]">
              {sk
                ? "Heslo je nastavené. Nechajte prázdne, ak ho nemeníte."
                : "A password is set. Leave this empty to keep it."}
            </span>
          )}
        </label>
      )}
      {value.watermark && unmarked.length > 0 && done === undefined && (
        <p role="alert" className="text-[var(--warn)]">
          {sk
            ? `Nápis ešte nemá ${plural(unmarked.length, "fotka", "fotky", "fotiek")}. Klient ich zatiaľ nevidí. Doplníte ho uložením.`
            : `Not marked yet: ${plural(unmarked.length, "photo", "photos")}. Clients can’t see them until you save.`}
        </p>
      )}
      {done !== undefined && (
        <p role="status" className="tabular-nums">
          {sk ? "Pripravujem náhľady " : "Preparing previews "}
          {done} / {todo.length}
        </p>
      )}
      <div className="flex justify-end">
        <Action kind="main" type="submit" disabled={pending}>
          {sk ? "Uložiť" : "Save"}
        </Action>
      </div>
    </form>
  );
}

"use client";

import Image from "next/image";
import { useRef, useState, useTransition } from "react";
import { sendSelection } from "./print";

/** Hearts stay in this browser until the client sends them. */
export default function SendSelection({
  id,
  sk,
  photographer,
  photos,
}: {
  id: string;
  sk: boolean;
  photographer: string | null;
  photos: { id: string; name: string; src: string }[];
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [name, setName] = useState("");
  const [state, setState] = useState<"sent" | "failed">();
  const [pending, start] = useTransition();
  function key() {
    // Sending again from the same browser replaces the first selection.
    const slot = "selection-" + id;
    try {
      const known = sessionStorage.getItem(slot);
      if (known) return known;
      const fresh = crypto.randomUUID();
      sessionStorage.setItem(slot, fresh);
      return fresh;
    } catch {
      return crypto.randomUUID();
    }
  }
  const who = photographer ?? (sk ? "Fotograf" : "The photographer");
  return (
    <>
      <button
        type="button"
        className="btn btn-main"
        onClick={() => {
          setState(undefined);
          dialog.current?.showModal();
        }}
      >
        {sk ? "Odoslať výber" : "Send selection"}
      </button>
      <dialog
        ref={dialog}
        aria-labelledby="send-title"
        className="m-auto max-h-[100dvh] w-full max-w-xl overscroll-contain bg-gray-1 p-5 text-gray-12 backdrop:bg-black/70 sm:rounded-2xl"
      >
        {state === "sent" ? (
          <div role="status" className="grid gap-4">
            <h2 id="send-title">
              {sk ? "Výber je odoslaný" : "Selection sent"}
            </h2>
            <p>
              {sk
                ? `${who} ho už vidí. Keď ho zmeníte, odošlite ho znova a nahradí ten predošlý.`
                : `${who} can see it now. If you change it, send it again and it replaces this one.`}
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                className="btn btn-main"
                onClick={() => dialog.current?.close()}
              >
                {sk ? "Hotovo" : "Done"}
              </button>
            </div>
          </div>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              start(async () => {
                const sent = await sendSelection(id, {
                  id: key(),
                  name,
                  photos: photos.map((photo) => ({
                    id: photo.id,
                    note: notes[photo.id] || undefined,
                  })),
                }).catch(() => false);
                setState(sent ? "sent" : "failed");
              });
            }}
          >
            <h2 id="send-title">
              {(sk ? "Odoslať výber" : "Send selection") +
                " · " +
                photos.length}
            </h2>
            <p className="text-gray-11">
              {sk
                ? `${who} uvidí vybrané fotky, vaše meno a poznámky.`
                : `${who} will see the photos you picked, your name and notes.`}
            </p>
            <label className="grid gap-1.5 font-medium">
              {sk ? "Vaše meno (nepovinné)" : "Your name (optional)"}
              <input
                className="input font-normal"
                autoComplete="name"
                maxLength={100}
                value={name}
                onChange={({ target }) => setName(target.value)}
              />
            </label>
            <ul className="grid max-h-[45dvh] gap-3 overflow-y-auto pr-1">
              {photos.map((photo) => (
                <li
                  key={photo.id}
                  className="grid grid-cols-[5rem_1fr] items-center gap-3"
                >
                  <Image
                    unoptimized
                    src={photo.src}
                    alt=""
                    width={160}
                    height={120}
                    className="aspect-[4/3] w-full rounded-lg bg-gray-2 object-contain"
                  />
                  <label className="grid min-w-0 gap-1 text-sm">
                    <span className="truncate">{photo.name}</span>
                    <input
                      className="input"
                      maxLength={300}
                      placeholder={
                        sk
                          ? "Poznámka, napríklad čiernobielo"
                          : "Note, such as black and white"
                      }
                      value={notes[photo.id] ?? ""}
                      onChange={({ target }) =>
                        setNotes({ ...notes, [photo.id]: target.value })
                      }
                    />
                  </label>
                </li>
              ))}
            </ul>
            {state === "failed" && (
              <p role="alert" className="text-red-11">
                {sk
                  ? "Výber sa neodoslal. Obnovte stránku a skúste to znova."
                  : "The selection wasn’t sent. Reload the page and try again."}
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-3">
              <button
                type="button"
                className="btn btn-quiet"
                onClick={() => dialog.current?.close()}
              >
                {sk ? "Zrušiť" : "Cancel"}
              </button>
              <button type="submit" className="btn btn-main" disabled={pending}>
                {sk ? "Odoslať fotografovi" : "Send to the photographer"}
              </button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}

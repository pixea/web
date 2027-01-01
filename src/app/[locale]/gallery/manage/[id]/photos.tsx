"use client";

import { AlertDialog } from "@radix-ui/themes";
import Image from "next/image";
import { useState, useTransition } from "react";
import { useToast } from "@/components/toast/toast";
import { Action } from "@/components/workspace-ui";
import type { Photo } from "@/studios/delivery";
import { dropPhotos, groupPhotos } from "@/studios/selection-actions";
import { plural } from "@/utils/plural";
import { manage } from "../../actions";
import Downloads from "./downloads";
import OrderPrints, { type Printable } from "./prints";

/** All photos by section. Ticking some opens what can be done with them. */
export default function Photos({
  id,
  revision,
  photos,
  cover,
  picked,
  shared,
  products,
  sk,
}: {
  id: string;
  revision: number;
  photos: Photo[];
  cover?: string;
  /** Photos in a selection the client sent. */
  picked: string[];
  shared: boolean;
  products: Printable[];
  sk: boolean;
}) {
  const { show } = useToast();
  const [chosen, setChosen] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [pending, start] = useTransition();
  const indexes = photos.flatMap((photo, i) =>
    chosen.includes(photo.id) ? [i] : [],
  );
  const ids = indexes.map((i) => photos[i].id);
  const sections = [
    ...new Set(photos.map((photo) => photo.section ?? "")),
  ].sort((a, b) => Number(!a) - Number(!b));
  const count = sk
    ? plural(ids.length, "fotka", "fotky", "fotiek")
    : plural(ids.length, "photo", "photos");
  const run = (work: () => Promise<unknown>) =>
    start(async () => {
      const done = await work().catch(() => false);
      if (done === false)
        show({
          type: "error",
          message: sk
            ? "Nepodarilo sa uložiť. Obnovte stránku."
            : "Not saved. Reload the page.",
        });
      else setChosen([]);
    });
  const toggle = (group: string[], on: boolean) =>
    setChosen((now) => [
      ...now.filter((photo) => !group.includes(photo)),
      ...(on ? group : []),
    ]);
  return (
    <>
      {ids.length > 0 && (
        <section
          className="card sticky top-2 z-10"
          data-tone="task"
          aria-label={sk ? "Vybrané fotky" : "Chosen photos"}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <strong className="font-semibold" role="status">
              {(sk ? "Vybrané: " : "Chosen: ") + count}
            </strong>
            <div className="flex flex-wrap justify-end gap-2">
              <Action type="button" onClick={() => setChosen([])}>
                {sk ? "Zrušiť výber" : "Clear"}
              </Action>
              {!shared && ids.length === 1 && ids[0] !== cover && (
                <Action
                  type="button"
                  disabled={pending}
                  onClick={() =>
                    run(async () => {
                      const form = new FormData();
                      form.set("operation", "cover");
                      form.set("photo", ids[0]);
                      await manage(id, revision, form);
                    })
                  }
                >
                  {sk ? "Použiť ako titulnú" : "Set cover"}
                </Action>
              )}
              {!shared && (
                <AlertDialog.Root>
                  <AlertDialog.Trigger>
                    <Action kind="danger" type="button" disabled={pending}>
                      {sk ? "Odobrať" : "Remove"}
                    </Action>
                  </AlertDialog.Trigger>
                  <AlertDialog.Content maxWidth="26rem">
                    <AlertDialog.Title>
                      {sk
                        ? "Odobrať fotky z galérie?"
                        : "Remove photos from the gallery?"}
                    </AlertDialog.Title>
                    <AlertDialog.Description>{count}</AlertDialog.Description>
                    <div className="mt-5 flex flex-wrap justify-end gap-3">
                      <AlertDialog.Cancel>
                        <Action>{sk ? "Zrušiť" : "Cancel"}</Action>
                      </AlertDialog.Cancel>
                      <AlertDialog.Action>
                        <Action
                          kind="danger"
                          onClick={() =>
                            run(() => dropPhotos(id, revision, ids))
                          }
                        >
                          {sk ? "Odobrať" : "Remove"}
                        </Action>
                      </AlertDialog.Action>
                    </div>
                  </AlertDialog.Content>
                </AlertDialog.Root>
              )}
              <Downloads
                id={id}
                revision={revision}
                photos={photos}
                indexes={indexes}
                sk={sk}
              />
              <OrderPrints
                id={id}
                revision={revision}
                indexes={indexes}
                products={products}
                sk={sk}
              />
            </div>
          </div>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              run(() => groupPhotos(id, ids, name));
            }}
          >
            <input
              className="input min-w-0 flex-1 basis-44"
              value={name}
              maxLength={60}
              list="sections"
              onChange={({ target }) => setName(target.value)}
              aria-label={sk ? "Časť galérie" : "Part of the gallery"}
              placeholder={
                sk ? "Časť galérie, napríklad Obrad" : "Part, such as Ceremony"
              }
            />
            <datalist id="sections">
              {sections.filter(Boolean).map((section) => (
                <option key={section} value={section} />
              ))}
            </datalist>
            <Action type="submit" disabled={pending}>
              {name.trim()
                ? sk
                  ? "Presunúť do časti"
                  : "Move to part"
                : sk
                  ? "Bez časti"
                  : "No part"}
            </Action>
          </form>
        </section>
      )}
      {sections.map((section) => {
        const group = photos.filter(
          (photo) => (photo.section ?? "") === section,
        );
        const all = group.every((photo) => chosen.includes(photo.id));
        return (
          <section key={section} className="grid gap-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="min-w-0 [overflow-wrap:anywhere]">
                {section ||
                  (sections.length > 1
                    ? sk
                      ? "Ostatné"
                      : "Other"
                    : sk
                      ? "Všetky fotky"
                      : "All photos")}{" "}
                <span className="text-base font-normal text-[var(--muted)]">
                  {group.length}
                </span>
              </h2>
              <Action
                type="button"
                onClick={() =>
                  toggle(
                    group.map((photo) => photo.id),
                    !all,
                  )
                }
              >
                {all
                  ? sk
                    ? "Odznačiť všetky"
                    : "Clear all"
                  : sk
                    ? "Označiť všetky"
                    : "Choose all"}
              </Action>
            </div>
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
              {group.map((photo) => (
                <li key={photo.id} className="min-w-0">
                  <label className="block cursor-pointer">
                    <span className="relative block">
                      <Image
                        unoptimized
                        width={480}
                        height={360}
                        src={`/api/gallery/${id}?owner=1&preview=1&photo=${photo.id}&v=${revision}`}
                        alt={photo.name}
                        className="aspect-[4/3] w-full rounded-xl bg-[var(--surface)] object-contain"
                      />
                      <input
                        type="checkbox"
                        className="absolute left-2 top-2 size-6 accent-[var(--action)]"
                        aria-label={(sk ? "Vybrať " : "Choose ") + photo.name}
                        checked={chosen.includes(photo.id)}
                        onChange={({ target }) =>
                          toggle([photo.id], target.checked)
                        }
                      />
                    </span>
                    <span className="mt-1 block truncate text-sm">
                      {photo.name}
                    </span>
                  </label>
                  {(photo.id === cover || picked.includes(photo.id)) && (
                    <p className="text-sm font-medium text-[var(--link)]">
                      {[
                        photo.id === cover && (sk ? "Titulná fotka" : "Cover"),
                        picked.includes(photo.id) &&
                          (sk ? "Vybral klient" : "Client’s pick"),
                      ]
                        .filter(Boolean)
                        .join(", ")}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </section>
        );
      })}
    </>
  );
}

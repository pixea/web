"use client";

import Image from "next/image";
import { useTransition } from "react";
import { TimeAgo } from "@/components/time-ago";
import { useToast } from "@/components/toast/toast";
import { Action, Card, Status } from "@/components/workspace-ui";
import type { Photo } from "@/studios/delivery";
import { markSelection } from "@/studios/selection-actions";
import type { Selection } from "@/studios/selections";
import { plural } from "@/utils/plural";
import Downloads from "./downloads";
import OrderPrints, { type Printable } from "./prints";

/** One selection as the client sent it. */
export default function ClientSelection({
  id,
  revision,
  client,
  selection,
  photos,
  products,
  agreed,
  sk,
}: {
  id: string;
  revision: number;
  client: string | null;
  selection: Selection;
  photos: Photo[];
  products: Printable[];
  agreed: number | null;
  sk: boolean;
}) {
  const { show } = useToast();
  const [pending, start] = useTransition();
  const notes = new Map(
    selection.photos.map((photo) => [photo.id, photo.note]),
  );
  const indexes = photos.flatMap((photo, i) =>
    notes.has(photo.id) ? [i] : [],
  );
  const noted = indexes.filter((i) => notes.get(photos[i].id)).length;
  async function copy() {
    const done = await navigator.clipboard
      .writeText(indexes.map((i) => photos[i].name).join("\n"))
      .then(
        () => true,
        () => false,
      );
    show(
      done
        ? {
            type: "success",
            message: sk ? "Názvy sú skopírované" : "Names copied",
          }
        : {
            type: "error",
            message: sk ? "Nepodarilo sa skopírovať." : "Could not copy.",
          },
    );
  }
  return (
    <Card
      tone={selection.seen ? undefined : "task"}
      title={selection.name ?? client ?? (sk ? "Klient" : "Client")}
      action={
        <Status tone={selection.seen ? "ok" : "info"}>
          {selection.seen
            ? sk
              ? "Vybavené"
              : "Done"
            : sk
              ? "Nový výber"
              : "New selection"}
        </Status>
      }
    >
      <p>
        {sk
          ? plural(indexes.length, "fotka", "fotky", "fotiek")
          : plural(indexes.length, "photo", "photos")}
        {agreed !== null &&
          (sk ? ` z ${agreed} dohodnutých` : ` of ${agreed} agreed`)}
        {noted > 0 &&
          (sk ? `, z toho ${noted} s poznámkou` : `, ${noted} with a note`)}
        <span className="text-[var(--muted)]">
          {sk ? " · odoslané " : " · sent "}
          <TimeAgo date={new Date(selection.sent).toISOString()} />
        </span>
      </p>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
        {indexes.map((i) => {
          const photo = photos[i];
          const note = notes.get(photo.id);
          return (
            <li key={photo.id} className="min-w-0">
              <Image
                unoptimized
                width={480}
                height={360}
                src={`/api/gallery/${id}?owner=1&preview=1&photo=${photo.id}&v=${revision}`}
                alt={photo.name}
                className="aspect-[4/3] w-full rounded-xl bg-[var(--surface)] object-contain"
              />
              <p className="mt-1 truncate text-sm">{photo.name}</p>
              {note && (
                <p className="mt-1 rounded-lg border border-[var(--line)] bg-[var(--page)] px-3 py-2 text-[0.9375rem] font-medium [overflow-wrap:anywhere]">
                  {note}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap justify-end gap-2">
        <Action
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              await markSelection(id, selection.id, !selection.seen);
            })
          }
        >
          {selection.seen
            ? sk
              ? "Vrátiť medzi nové"
              : "Mark as new"
            : sk
              ? "Označiť ako vybavené"
              : "Mark as done"}
        </Action>
        <Action type="button" onClick={copy}>
          {sk ? "Kopírovať názvy súborov" : "Copy file names"}
        </Action>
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
          kind={selection.seen ? "plain" : "main"}
        />
      </div>
    </Card>
  );
}

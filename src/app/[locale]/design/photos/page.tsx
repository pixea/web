"use client";

import {
  ExclamationTriangleIcon,
  PhotoIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";
import { useRef, useState } from "react";
import { Copies } from "@/components/shop/copies";
import { PhotoThumb } from "@/components/shop/photo-thumb";
import { PrintRoom } from "@/components/shop/print-room";
import { SizePicker } from "@/components/shop/size-picker";
import { useRouter } from "@/i18n/routing";
import { mainButton, quietButton, sizeLabel, sizeOptions, Steps } from "../parts";
import {
  linePrice,
  printCount,
  printed,
  quality,
  samplePhotos,
  unitPrice,
  type Photo,
} from "../sample";
import { useCopy, useDesign } from "../state";

async function readPhoto(file: File): Promise<Photo> {
  // The preview keeps the file in this tab. It is never uploaded.
  const src = URL.createObjectURL(file);
  const image = new window.Image();
  image.src = src;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
  return {
    id: crypto.randomUUID(),
    src,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

export default function PhotosScreen() {
  const { t, money, prints } = useCopy();
  const { draft, setDraft, saveDraft } = useDesign();
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [selected, setSelected] = useState<string>();
  const [failed, setFailed] = useState<string[]>([]);
  const [opening, setOpening] = useState(0);

  const photo = draft.photos.find(({ id }) => id === selected) ?? draft.photos[0];
  const rating = photo && quality(photo, draft.size);

  const addFiles = async (files: File[]) => {
    setFailed([]);
    setOpening(files.length);
    const results = await Promise.allSettled(files.map(readPhoto));
    setOpening(0);
    const added = results.flatMap((r) =>
      r.status === "fulfilled" ? [r.value] : [],
    );
    setFailed(
      files.filter((_, i) => results[i].status === "rejected").map((f) => f.name),
    );
    if (!added.length) return;
    setDraft({ photos: [...draft.photos, ...added] });
    setSelected(added[0].id);
  };

  return (
    <>
      <Steps current={0} />
      <h1>{t.products[draft.product][0]}</h1>
      <div className="mt-4 grid items-start gap-x-10 gap-y-6 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="flex min-w-0 flex-col gap-5">
          {photo ? (
            <figure className="flex flex-col gap-2.5">
              <PrintRoom
                src={photo.src}
                alt={t.photos.select}
                scale={t.photos.scale}
                product={draft.product}
                {...printed(photo, draft.size)}
                className="aspect-[5/4] rounded-[1.25rem]"
              />
              <figcaption className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
              <span>
                <strong>{sizeLabel(draft.size)}</strong> {t.photos.a4}
              </span>
              <span
                role="status"
                className={
                  "font-semibold " +
                  (rating === "soft" ? "text-[var(--danger)]" : "text-[var(--ok)]")
                }
              >
                {t.photos.quality[rating!]}
              </span>
            </figcaption>
            </figure>
          ) : (
            <div className="flex aspect-[5/4] flex-col items-center justify-center gap-3 rounded-[1.25rem] bg-[var(--surface)] p-6 text-center">
              <PhotoIcon aria-hidden className="size-10 text-[var(--muted)]" />
              <p>{t.photos.empty}</p>
            </div>
          )}

          <section>
            <h2>{t.photos.title}</h2>
            <p className="mb-3 text-sm text-[var(--muted)]">{t.photos.hint}</p>
            <ul className="flex flex-wrap gap-2.5">
              {draft.photos.map((item) => (
                <PhotoThumb
                  key={item.id}
                  src={item.src}
                  selected={item.id === photo?.id}
                  labels={{ select: t.photos.select, remove: t.photos.remove }}
                  onSelect={() => setSelected(item.id)}
                  onRemove={() =>
                    setDraft({
                      photos: draft.photos.filter(({ id }) => id !== item.id),
                    })
                  }
                />
              ))}
              {Array.from({ length: opening }, (_, index) => (
                <li
                  key={"opening" + index}
                  className="skeleton size-[5.25rem] rounded-[0.875rem]"
                />
              ))}
              <li className="h-[5.25rem]">
                <button
                  type="button"
                  disabled={opening > 0}
                  onClick={() => input.current?.click()}
                  className="flex h-full items-center justify-center gap-1.5 rounded-[0.875rem] border-[1.5px] border-dashed border-[var(--link)] px-4 font-semibold text-[var(--link)] hover:bg-[var(--tint)]"
                >
                  <PlusIcon aria-hidden className="size-5" />
                  {t.photos.add}
                </button>
              </li>
            </ul>
            <input
              ref={input}
              type="file"
              multiple
              accept="image/*"
              hidden
              aria-label={t.photos.add}
              onChange={(event) => {
                void addFiles(Array.from(event.target.files ?? []));
                event.target.value = "";
              }}
            />
            {!draft.photos.length && (
              <button
                type="button"
                className={quietButton + " mt-3"}
                onClick={() => setDraft({ photos: samplePhotos })}
              >
                {t.photos.sample}
              </button>
            )}
            {failed.length > 0 && (
              <p
                role="alert"
                className="mt-3 flex gap-2.5 rounded-[0.875rem] bg-[var(--danger-tint)] px-4 py-3 text-[var(--danger)]"
              >
                <ExclamationTriangleIcon aria-hidden className="mt-0.5 size-5 shrink-0" />
                <span className="min-w-0 break-words">
                  {t.photos.failed} {failed.join(", ")}
                </span>
              </p>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-6">
          <section>
            <h2 className="mb-2.5">{t.photos.size}</h2>
            <SizePicker
              label={t.photos.size}
              value={draft.size}
              onChange={(size) => setDraft({ size })}
              options={sizeOptions.map((option) => ({
                ...option,
                detail: `${money(unitPrice(draft.product, option.id))} ${t.photos.each}`,
              }))}
            />
          </section>
          <section>
            <h2 className="mb-2.5">{t.photos.copies}</h2>
            <div className="flex flex-wrap items-center gap-3">
              <Copies
                value={draft.copies}
                onChange={(copies) => setDraft({ copies })}
                labels={{
                  group: t.photos.copies,
                  fewer: t.photos.fewer,
                  more: t.photos.more,
                }}
              />
              <span className="text-[var(--muted)]">{t.photos.ofEach}</span>
            </div>
          </section>
          <div className="sticky bottom-0 z-[1] -mx-4 flex items-center justify-between gap-4 border-t border-[var(--line)] bg-[var(--page)] px-4 py-3 md:static md:mx-0 md:bg-transparent md:px-0 md:pt-5">
            <p aria-live="polite">
              <span className="block text-sm text-[var(--muted)]">
                {prints(printCount(draft))}
              </span>
              <strong className="text-2xl leading-tight tabular-nums">
                {money(linePrice(draft))}
              </strong>
            </p>
            <button
              type="button"
              className={mainButton}
              disabled={!draft.photos.length}
              onClick={() => {
                saveDraft();
                router.push("/design/order");
              }}
            >
              {draft.id ? t.photos.update : t.photos.save}
            </button>
          </div>
        </div>
      </div>
    </>
  );
}

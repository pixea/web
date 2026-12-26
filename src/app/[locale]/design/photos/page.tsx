"use client";

import { Button, Callout } from "@radix-ui/themes";
import {
  ExclamationTriangleIcon,
  PhotoIcon,
  PlusIcon,
} from "@heroicons/react/24/outline";
import { useRef, useState } from "react";
import { Copies } from "@/components/shop/copies";
import { PhotoThumb } from "@/components/shop/photo-thumb";
import { SizePicker } from "@/components/shop/size-picker";
import { SizePreview } from "@/components/shop/size-preview";
import { useRouter } from "@/i18n/routing";
import { h1, h2, mainButton, Steps } from "../parts";
import {
  linePrice,
  printCount,
  printed,
  quality,
  samplePhotos,
  sizes,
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

  const photo = draft.photos.find(({ id }) => id === selected) ?? draft.photos[0];
  const sizeLabel = (id: string) => id.replace("x", " × ") + " cm";
  const rating = photo && quality(photo, draft.size);

  const addFiles = async (files: File[]) => {
    const results = await Promise.allSettled(files.map(readPhoto));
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
      <h1 className={h1}>{t.products[draft.product][0]}</h1>
      <div className="mt-6 grid gap-x-14 gap-y-8 md:grid-cols-2">
        <div className="flex min-w-0 flex-col gap-6">
          {photo ? (
            <SizePreview
              src={photo.src}
              alt={t.photos.select}
              {...printed(photo, draft.size)}
            >
              <span>
                <strong>{sizeLabel(draft.size)}</strong> {t.photos.a4}
              </span>
              <span
                role="status"
                className={
                  "font-semibold " +
                  (rating === "soft" ? "text-red-11" : "text-green-11")
                }
              >
                {t.photos.quality[rating!]}
              </span>
            </SizePreview>
          ) : (
            <div className="flex aspect-[125/98] flex-col items-center justify-center gap-3 rounded-5 bg-gray-3 p-6 text-center">
              <PhotoIcon aria-hidden className="size-12 text-gray-11" />
              <p>{t.photos.empty}</p>
            </div>
          )}

          <section>
            <h2 className={h2}>{t.photos.title}</h2>
            <p className="mb-4 text-base text-gray-11">{t.photos.hint}</p>
            <ul className="grid grid-cols-3 gap-3 xs:grid-cols-4">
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
              <li className="aspect-square">
                <button
                  type="button"
                  onClick={() => input.current?.click()}
                  className="flex size-full flex-col items-center justify-center gap-1 rounded-4 border-2 border-dashed border-blue-9 p-1 text-base font-semibold leading-tight text-blue-11 hover:bg-blue-3"
                >
                  <PlusIcon aria-hidden className="size-6" />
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
              <Button
                size="4"
                variant="soft"
                mt="4"
                onClick={() => setDraft({ photos: samplePhotos })}
              >
                {t.photos.sample}
              </Button>
            )}
            {failed.length > 0 && (
              <Callout.Root color="red" size="2" mt="4" role="alert">
                <Callout.Icon>
                  <ExclamationTriangleIcon className="size-5" />
                </Callout.Icon>
                <Callout.Text size="3" className="break-words">
                  {t.photos.failed} {failed.join(", ")}
                </Callout.Text>
              </Callout.Root>
            )}
          </section>
        </div>

        <div className="flex min-w-0 flex-col gap-8">
          <section>
            <h2 className={h2 + " mb-3"}>{t.photos.size}</h2>
            <SizePicker
              label={t.photos.size}
              value={draft.size}
              onChange={(size) => setDraft({ size })}
              options={sizes.map(({ id }) => ({
                id,
                label: sizeLabel(id),
                detail: `${money(unitPrice(draft.product, id))} ${t.photos.each}`,
              }))}
            />
          </section>
          <section>
            <h2 className={h2 + " mb-3"}>{t.photos.copies}</h2>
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
              <span className="text-gray-11">{t.photos.ofEach}</span>
            </div>
          </section>
          <div className="sticky bottom-0 z-[1] -mx-4 flex items-center justify-between gap-4 border-t border-gray-6 bg-panel-solid px-4 py-4 md:static md:mx-0 md:px-0 md:pt-6">
            <p aria-live="polite">
              <span className="block text-base text-gray-11">
                {prints(printCount(draft))}
              </span>
              <strong className="text-2xl leading-tight tabular-nums md:text-3xl">
                {money(linePrice(draft))}
              </strong>
            </p>
            <Button
              size="4"
              className={mainButton}
              disabled={!draft.photos.length}
              onClick={() => {
                saveDraft();
                router.push("/design/order");
              }}
            >
              {draft.id ? t.photos.update : t.photos.save}
            </Button>
          </div>
        </div>
      </div>
    </>
  );
}

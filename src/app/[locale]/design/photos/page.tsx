"use client";

import { FieldLabel } from "@/components/field-label";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PrintEditor, type Panel } from "@/components/shop/print-editor";
import { useRouter } from "@/i18n/navigation";
import {
  linePrice,
  printCount,
  products,
  samplePhotos,
  sizes,
  unitPrice,
  type Photo,
  type ProductId,
} from "../sample";
import { useCopy, useDesign } from "../state";

async function readPhoto(photo: Photo): Promise<Photo> {
  const { src } = photo;
  const image = new window.Image();
  image.src = src;
  try {
    await image.decode();
  } catch (error) {
    URL.revokeObjectURL(src);
    throw error;
  }
  return {
    ...photo,
    width: image.naturalWidth,
    height: image.naturalHeight,
  };
}

export default function PhotosScreen() {
  const { t, money } = useCopy();
  const print = useTranslations("Print");
  const item = useTranslations("OrderItem");
  const { draft, setDraft, saveDraft } = useDesign();
  const router = useRouter();
  const [failed, setFailed] = useState<string[]>([]);
  const [opening, setOpening] = useState<Photo[]>([]);
  const [panel, setPanel] = useState<Panel>("files");

  const addFiles = async (files: File[]) => {
    setFailed([]);
    // Give each file its final slot and URL before decoding starts.
    const pending = files.map((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      src: URL.createObjectURL(file),
      width: 0,
      height: 0,
    }));
    setOpening(pending);
    const results = await Promise.allSettled(pending.map(readPhoto));
    setOpening([]);
    const added = results.flatMap((r) =>
      r.status === "fulfilled" ? [r.value] : [],
    );
    setFailed(
      files
        .filter((_, i) => results[i].status === "rejected")
        .map((f) => f.name),
    );
    if (added.length) setDraft({ photos: [...draft.photos, ...added] });
  };

  const busy = opening.length > 0;
  const preview = { ...draft, photos: [...draft.photos, ...opening] };
  const count = printCount(preview);

  return (
    <div className="contents" inert={busy} aria-busy={busy}>
      <PrintEditor
        title={print("settings")}
        panel={panel}
        onPanel={setPanel}
        home="files"
        hint={t.photos.hint}
        preparing={busy}
        photos={preview.photos.map((photo, index) => ({
          ...photo,
          number: index + 1,
          thumb: photo.src,
          copies: photo.copies ?? 1,
        }))}
        accept="image/*"
        problem={
          failed.length > 0 && (
            <p>
              {print("failed")} {failed.join(", ")}
            </p>
          )
        }
        onAdd={(files) => void addFiles(files)}
        onRemove={(id) =>
          setDraft({ photos: draft.photos.filter((photo) => photo.id !== id) })
        }
        onPhotoCopies={(id, copies) =>
          setDraft({
            photos: draft.photos.map((photo) =>
              photo.id === id ? { ...photo, copies } : photo,
            ),
          })
        }
        addExtra={
          !draft.photos.length && (
            <button
              type="button"
              className="btn btn-quiet"
              onClick={() => setDraft({ photos: samplePhotos })}
            >
              {t.photos.sample}
            </button>
          )
        }
        product={
          <label className="flex flex-col gap-2.5">
            <span className="text-xl font-bold leading-snug">
              <FieldLabel required>{item("product")}</FieldLabel>
            </span>
            <select
              className="input"
              value={draft.product}
              onChange={({ target }) =>
                setDraft({ product: target.value as ProductId })
              }
            >
              {products.map(({ id }) => (
                <option key={id} value={id}>
                  {t.products[id][0]}
                </option>
              ))}
            </select>
          </label>
        }
        sizes={sizes.map((size) => ({
          ...size,
          detail: print("each", {
            price: money(unitPrice(draft.product, size.id)),
          }),
        }))}
        size={draft.size}
        onSize={(size) => setDraft({ size })}
        count={item("printCount", { count })}
        price={money(linePrice(preview))}
        action={
          <button
            type="button"
            className="btn btn-main shrink-0"
            disabled={busy || !count}
            onClick={() => {
              saveDraft();
              router.push("/design/order");
            }}
          >
            {item("continue")}
          </button>
        }
      />
    </div>
  );
}

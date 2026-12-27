"use client";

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
    name: file.name,
    src,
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
  const [opening, setOpening] = useState(0);
  const [panel, setPanel] = useState<Panel>("settings");

  const addFiles = async (files: File[]) => {
    setFailed([]);
    setOpening(files.length);
    const results = await Promise.allSettled(files.map(readPhoto));
    setOpening(0);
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

  const count = printCount(draft);

  return (
    <PrintEditor
      title={print("settings")}
      panel={panel}
      onPanel={setPanel}
      back={{ to: "/design/home", place: "home" }}
      hint={t.photos.hint}
      photos={draft.photos.map((photo) => ({
        ...photo,
        thumb: photo.src,
        copies: photo.copies ?? 1,
      }))}
      uploads={Array.from({ length: opening }, (_, index) => (
        <span key={index} className="skeleton h-14 rounded-[0.875rem]" />
      ))}
      uploadStatus={
        opening > 0 && <span className="skeleton h-14 rounded-[0.875rem]" />
      }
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
            {item("product")}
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
      price={money(linePrice(draft))}
      action={
        <button
          type="button"
          className="btn btn-main shrink-0"
          disabled={!count}
          onClick={() => {
            saveDraft();
            router.push("/design/order");
          }}
        >
          {item("continue")}
        </button>
      }
    />
  );
}

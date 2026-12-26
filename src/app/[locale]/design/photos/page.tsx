"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { PrintEditor } from "@/components/shop/print-editor";
import { useRouter } from "@/i18n/routing";
import { linePrice, samplePhotos, sizes, unitPrice, type Photo } from "../sample";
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
  const { draft, setDraft, saveDraft } = useDesign();
  const router = useRouter();
  const [failed, setFailed] = useState<string[]>([]);
  const [opening, setOpening] = useState(0);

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
    if (added.length) setDraft({ photos: [...draft.photos, ...added] });
  };

  return (
    <PrintEditor
      title={t.products[draft.product][0]}
      hint={t.photos.hint}
      photos={draft.photos.map((photo) => ({ ...photo, thumb: photo.src }))}
      opening={opening}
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
      photoExtra={
        !draft.photos.length && (
          <button
            type="button"
            className="btn btn-quiet self-start"
            onClick={() => setDraft({ photos: samplePhotos })}
          >
            {t.photos.sample}
          </button>
        )
      }
      sizes={sizes.map((size) => ({
        ...size,
        detail: print("each", { price: money(unitPrice(draft.product, size.id)) }),
      }))}
      size={draft.size}
      onSize={(size) => setDraft({ size })}
      copies={draft.copies}
      onCopies={(copies) => setDraft({ copies })}
      total={linePrice(draft)}
      action={
        <button
          type="button"
          className="btn btn-main"
          disabled={!draft.photos.length}
          onClick={() => {
            saveDraft();
            router.push("/design/order");
          }}
        >
          {draft.id ? t.photos.update : t.photos.save}
        </button>
      }
    />
  );
}

"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";
import { printed, quality, sizeLabel, type Size } from "./print";
import { PrintRoom } from "./print-room";

const butterfly = { src: "/design/butterfly.jpg", width: 2040, height: 1360 };
const dog = { src: "/design/dog.jpg", width: 1100, height: 733 };

/** Any photo at its real printed size. The visitor's own never leaves the
 *  device: it is only shown from memory. */
export function SizeTry({
  sizes,
  material = "panel",
}: {
  /** Smallest first. */
  sizes: Size[];
  material?: string;
}) {
  const t = useTranslations("Try");
  const locale = useLocale();
  const input = useRef<HTMLInputElement>(null);
  const status = useId();
  const [picked, setPicked] = useState<string>();
  const example = material === "magnet" ? dog : butterfly;
  const [photo, setPhoto] = useState(example);
  const [failed, setFailed] = useState(false);
  const shown =
    sizes.find(({ id }) => id === picked) ??
    sizes[Math.floor(sizes.length / 2)];
  const own = photo !== example;
  useEffect(() => {
    if (own) return () => URL.revokeObjectURL(photo.src);
  }, [own, photo.src]);

  async function choose(file?: File) {
    if (!file) return;
    const src = URL.createObjectURL(file);
    const image = new Image();
    image.src = src;
    try {
      await image.decode();
      setPhoto({ src, width: image.naturalWidth, height: image.naturalHeight });
      setFailed(false);
    } catch {
      URL.revokeObjectURL(src);
      setFailed(true);
    }
  }

  return (
    <div className="size-try">
      <PrintRoom
        src={photo.src}
        alt={own ? t("own") : t("example")}
        product={material}
        {...printed(photo, shown)}
        className="h-[19rem] rounded-[1.25rem] sm:h-[27rem] md:h-[32rem]"
      />
      <div className="flex flex-col gap-3">
        {sizes.length > 1 && (
          <div
            role="group"
            aria-label={t("size")}
            className="grid grid-cols-2 gap-2"
          >
            {sizes.map((size) => (
              <button
                key={size.id}
                type="button"
                aria-pressed={size === shown}
                onClick={() => setPicked(size.id)}
                className="choice min-h-12 whitespace-nowrap font-semibold tabular-nums"
              >
                {sizeLabel(size, locale)} cm
              </button>
            ))}
          </div>
        )}
        <button
          type="button"
          className="btn btn-quiet"
          onClick={() => input.current?.click()}
          aria-describedby={status}
        >
          <PhotoIcon aria-hidden className="size-5" />
          {own ? t("another") : t("choose")}
        </button>
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={(event) => {
            choose(event.target.files?.[0]);
            event.target.value = "";
          }}
        />
        <p
          id={status}
          aria-live="polite"
          className={
            failed ? "text-[var(--danger)]" : "text-sm text-[var(--muted)]"
          }
        >
          {failed ? t("failed") : own ? t(quality(photo, shown)) : t("private")}
        </p>
      </div>
    </div>
  );
}

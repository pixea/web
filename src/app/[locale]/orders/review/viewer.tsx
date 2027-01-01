"use client";

import Image from "next/image";
import { useState } from "react";
import type { Crop } from "@/utils/photo-fit";
import { cropArea, photoFit } from "@/utils/photo-fit";

type View = "crop" | "print" | "full";

/** One photo the way it will be printed, with the cut-off parts dimmed. */
export default function Viewer({
  src,
  name,
  metadata,
  crop,
  size,
  sk,
}: {
  src?: string;
  name: string;
  metadata: { width?: number; height?: number };
  crop?: Crop;
  size: number[];
  sk: boolean;
}) {
  const [view, setView] = useState<View>("crop");
  const [loaded, setLoaded] = useState<{ width: number; height: number }>();
  const [failed, setFailed] = useState(false);
  const fit = photoFit(loaded ?? metadata, size);
  const area = fit && cropArea(fit, crop);
  const trims = !!fit && !!(fit.trimX || fit.trimY);
  const shown = view === "print" && !trims ? "crop" : view;
  const views: [View, string][] = [
    ["crop", sk ? "Celá fotka" : "Whole photo"],
    ...(trims
      ? ([["print", sk ? "Ako sa vytlačí" : "As printed"]] as [View, string][])
      : []),
    ["full", "100 %"],
  ];
  const box =
    shown === "print" && area ? area : (fit ?? { width: 3, height: 2 });
  const image = src && !failed && (
    <Image
      unoptimized
      src={src}
      alt={name}
      width={fit?.width ?? 600}
      height={fit?.height ?? 400}
      onError={() => setFailed(true)}
      onLoad={({ currentTarget }) =>
        setLoaded({
          width: currentTarget.naturalWidth,
          height: currentTarget.naturalHeight,
        })
      }
      className={
        shown === "full"
          ? "m-auto block h-auto w-auto max-w-none"
          : shown === "print"
            ? "absolute block h-auto max-w-none"
            : "block size-full object-contain"
      }
      style={
        shown === "print" && area && fit
          ? {
              width: `${(100 * fit.width) / area.width}%`,
              left: `${(-100 * area.left) / area.width}%`,
              top: `${(-100 * area.top) / area.height}%`,
            }
          : undefined
      }
    />
  );
  return (
    <div className="grid min-w-0 gap-3">
      <div className="h-[min(78vw,58dvh)] min-h-60 overflow-hidden rounded-[1.25rem] bg-[var(--surface)]">
        {!image ? (
          <p className="grid h-full place-items-center px-6 text-center text-[var(--muted)]">
            {src
              ? sk
                ? "Náhľad sa nedá zobraziť. Stiahnite si originál."
                : "No preview. Download the original instead."
              : sk
                ? "Originál fotky chýba."
                : "The original photo is missing."}
          </p>
        ) : shown === "full" ? (
          <div
            // Arrow keys scroll here instead of changing the photo.
            data-scroll
            tabIndex={0}
            role="region"
            aria-label={sk ? "Fotka v plnej veľkosti" : "Photo at full size"}
            className="flex size-full overflow-auto"
          >
            {image}
          </div>
        ) : (
          <div className="grid size-full place-items-center p-3 [container-type:size] sm:p-5">
            <div
              className="relative overflow-hidden"
              style={{
                aspectRatio: `${box.width} / ${box.height}`,
                width: `min(100cqw, ${(100 * box.width) / box.height}cqh)`,
              }}
            >
              {image}
              {shown === "crop" && trims && area && (
                <div
                  aria-hidden
                  className="pointer-events-none absolute border-2 border-white"
                  style={{
                    inset: area.inset,
                    boxShadow: "0 0 0 100vmax rgb(0 0 0 / 60%)",
                  }}
                />
              )}
            </div>
          </div>
        )}
      </div>
      {image && (
        <div
          role="group"
          aria-label={sk ? "Zobrazenie" : "View"}
          className="flex w-fit max-w-full rounded-xl bg-[var(--surface)] p-1 font-medium"
        >
          {views.map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={shown === key}
              onClick={() => setView(key)}
              className="min-h-10 rounded-lg px-3 aria-pressed:bg-[var(--page)] aria-pressed:font-semibold aria-pressed:shadow-sm [@media(pointer:coarse)]:min-h-11"
            >
              {label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

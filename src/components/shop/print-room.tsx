"use client";

import { CheckIcon, DocumentIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

/** Centimetres of wall to show, so the print always fits, and an A4 sheet
 *  beside it when enabled. */
const wallSpan = (width: number, height: number, sheet: boolean) =>
  Math.max(sheet ? 62 : 48, width * 1.2 + (sheet ? 36 : 14), height * 1.7);

/** A photo at its real printed size, with A4 visible by default in size comparisons. */
export function PrintRoom({
  src,
  alt,
  type,
  width,
  height,
  product,
  crop,
  priority,
  onReady,
  className,
}: {
  src?: string;
  alt: string;
  /** Shown on the print when the file has no picture, such as "PDF". */
  type?: string;
  /** Printed size in centimetres. */
  width: number;
  height: number;
  product?: string;
  crop?: { x: number; y: number };
  priority?: boolean;
  onReady?: (image: HTMLImageElement) => void;
  className?: string;
}) {
  const t = useTranslations("Print");
  const [sheet, setSheet] = useState(!!product);
  const Icon = sheet ? CheckIcon : DocumentIcon;
  const view = {
    "--w": width,
    "--h": height,
    "--span": wallSpan(width, height, sheet),
  } as CSSProperties;
  return (
    <div className={cn("room", className)}>
      <div className="room-view" style={view}>
        {/* The wall picks up the photo's own colours. */}
        {src && (
          <Photo
            aria-hidden
            src={src}
            alt=""
            sizes="64px"
            skeleton={false}
            className="room-glow"
          />
        )}
        <div className="room-hang">
          <div className="room-print" data-product={product}>
            {src ? (
              <Photo
                src={src}
                alt={alt}
                priority={priority}
                position={crop}
                onReady={onReady}
                sizes="(min-width: 1024px) 560px, 90vw"
                className="size-full"
              />
            ) : (
              <span className="flex size-full items-center justify-center bg-white font-semibold text-[#14161c]">
                {type}
              </span>
            )}
          </div>
          <div aria-hidden className="room-a4" data-shown={sheet}>
            <div>
              <span>A4</span>
              {t("scale")}
            </div>
          </div>
        </div>
      </div>
      <button
        type="button"
        className="room-compare"
        aria-pressed={sheet}
        onClick={() => setSheet(!sheet)}
      >
        <Icon aria-hidden className="size-5" />
        {t("a4")}
      </button>
    </div>
  );
}

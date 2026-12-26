import { useTranslations } from "next-intl";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

/** Centimetres of wall to show, so the print and an A4 sheet always fit. */
export const wallSpan = (width: number) => Math.max(62, width * 1.2 + 36);

/** A photo at its real printed size, on a wall beside an A4 sheet. */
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
  onReady?: (size: { width: number; height: number }) => void;
  className?: string;
}) {
  const t = useTranslations("Print");
  const view = {
    "--w": width,
    "--h": height,
    "--span": wallSpan(Math.max(width, height * 0.9)),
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
          <div aria-hidden className="room-a4">
            <span>A4</span>
            {t("scale")}
          </div>
        </div>
      </div>
    </div>
  );
}

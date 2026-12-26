import Image from "next/image";
import type { ReactNode } from "react";

// The wall is this many centimetres across, so everything on it is to scale.
const wall = { width: 125, height: 98 };
const share = (cm: number) => (cm / wall.width) * 100 + "%";

/** A photo at its real printed size beside an A4 sheet. */
export function SizePreview({
  src,
  alt,
  width,
  height,
  children,
}: {
  src: string;
  alt: string;
  /** Printed size in centimetres. */
  width: number;
  height: number;
  children?: ReactNode;
}) {
  return (
    <figure className="flex flex-col gap-3">
      <div
        className="flex w-full items-center justify-center overflow-hidden rounded-5 bg-blue-4"
        style={{ aspectRatio: `${wall.width} / ${wall.height}`, gap: share(4) }}
      >
        <div
          className="relative shrink-0 shadow-lg motion-safe:transition-[width] motion-safe:duration-200"
          style={{ width: share(width), aspectRatio: `${width} / ${height}` }}
        >
          <Image
            src={src}
            alt={alt}
            fill
            unoptimized={src.startsWith("blob:")}
            sizes="(min-width: 1024px) 400px, 75vw"
            className="object-cover"
          />
        </div>
        <div
          aria-hidden
          className="flex shrink-0 items-end justify-center border border-dashed border-gray-11 text-sm text-gray-11"
          style={{ width: share(21), aspectRatio: "21 / 29.7" }}
        >
          A4
        </div>
      </div>
      {children && (
        <figcaption className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-base">
          {children}
        </figcaption>
      )}
    </figure>
  );
}

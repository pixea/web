import Image from "next/image";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** Centimetres of wall to show, so the print and an A4 sheet always fit. */
export const wallSpan = (width: number) => Math.max(62, width * 1.2 + 36);

/** A photo at its real printed size, on a wall beside an A4 sheet. */
export function PrintRoom({
  src,
  alt,
  scale,
  width,
  height,
  product,
  priority,
  className,
}: {
  src: string;
  alt: string;
  /** Small note under "A4", such as "to scale". */
  scale: string;
  /** Printed size in centimetres. */
  width: number;
  height: number;
  product?: string;
  priority?: boolean;
  className?: string;
}) {
  const local = src.startsWith("blob:");
  const view = {
    "--w": width,
    "--h": height,
    "--span": wallSpan(Math.max(width, height * 0.9)),
  } as CSSProperties;
  return (
    <div className={cn("room", className)}>
      <div className="room-view" style={view}>
        {/* The wall picks up the photo's own colours. */}
        <Image
          key={"glow" + src}
          aria-hidden
          src={src}
          alt=""
          width={64}
          height={64}
          unoptimized={local}
          className="room-glow"
        />
        <div className="room-hang">
          <div className="room-print" data-product={product}>
            <Image
              key={src}
              src={src}
              alt={alt}
              fill
              priority={priority}
              unoptimized={local}
              sizes="(min-width: 1024px) 560px, 90vw"
              className="object-cover"
            />
          </div>
          <div aria-hidden className="room-a4">
            <span>A4</span>
            {scale}
          </div>
        </div>
      </div>
    </div>
  );
}

import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

export type Material = "paper" | "canvas" | "panel" | "magnet";
export type Finish = "glossy" | "matte";

/** Magnets can share the catalogue image of a paper print. */
export const materialOf = (image: string | null, name?: string): Material =>
  name && /magnet/i.test(name)
    ? "magnet"
    : image?.endsWith("/canvas.jpg")
      ? "canvas"
      : image?.endsWith("/panel.jpg")
        ? "panel"
        : "paper";

/** A print with real edges. Canvas is woven, soft and carries the photo around
 *  its sides, a panel shows its board and paper has a white border. Turn it
 *  with a CSS transform inside an element that has a perspective. See Tilt. */
export function Print3D({
  src,
  alt = "",
  material,
  finish = "glossy",
  sizes,
  priority,
  onReady,
  className,
  style,
}: {
  src: string;
  alt?: string;
  material: Material;
  /** The surface of paper prints. */
  finish?: Finish;
  sizes: string;
  priority?: boolean;
  onReady?: () => void;
  /** Sets the size, for example an aspect ratio and a width. */
  className?: string;
  style?: CSSProperties;
}) {
  return (
    <span
      className={cn("p3", className)}
      data-material={material}
      data-finish={
        material === "paper" || material === "magnet" ? finish : undefined
      }
      style={style}
    >
      <span aria-hidden className="p3-shadow" />
      {material !== "paper" &&
        ["left", "right", "top", "bottom"].map((side) => (
          <span key={side} aria-hidden className={`p3-side p3-${side}`}>
            {material === "canvas" && (
              <Photo src={src} alt="" sizes={sizes} skeleton={false} />
            )}
          </span>
        ))}
      <span className="p3-front">
        <Photo
          src={src}
          alt={alt}
          sizes={sizes}
          priority={priority}
          onReady={onReady}
          className="size-full"
        />
        {material === "canvas" && <span aria-hidden className="p3-weave" />}
        <span aria-hidden className="p3-light" />
      </span>
    </span>
  );
}

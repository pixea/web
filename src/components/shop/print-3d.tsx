import { getImageProps } from "next/image";
import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

export type Material = "paper" | "canvas" | "panel";
export type Finish = "glossy" | "matte";

/** What the product's catalogue picture shows it is made of. */
export const materialOf = (image: string | null): Material =>
  image?.endsWith("/canvas.jpg")
    ? "canvas"
    : image?.endsWith("/panel.jpg")
      ? "panel"
      : "paper";

const LAYERS = 12;

/** Stretched fabric has soft edges, which flat sides can't show. Thin rounded
 *  layers of the photo stacked behind the front give it a round edge that the
 *  picture runs over. */
function CanvasEdge({ src }: { src: string }) {
  const small = getImageProps({ src, alt: "", width: 256, height: 171 }).props;
  return Array.from({ length: LAYERS }, (_, n) => (
    <span
      key={n}
      aria-hidden
      className="p3-layer"
      style={
        {
          "--n": n / (LAYERS - 1),
          backgroundImage: `linear-gradient(var(--shade), var(--shade)), url("${small.src}")`,
        } as CSSProperties
      }
    />
  ));
}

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
      data-finish={material === "paper" ? finish : undefined}
      style={style}
    >
      <span aria-hidden className="p3-shadow" />
      {material === "canvas" && <CanvasEdge src={src} />}
      {material === "panel" &&
        ["left", "right", "top", "bottom"].map((side) => (
          <span key={side} aria-hidden className={`p3-side p3-${side}`} />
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

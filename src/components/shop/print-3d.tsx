import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

export type Material = "paper" | "canvas" | "panel";

/** What the product's catalogue picture shows it is made of. */
export const materialOf = (image: string | null): Material =>
  image?.endsWith("/canvas.jpg")
    ? "canvas"
    : image?.endsWith("/panel.jpg")
      ? "panel"
      : "paper";

/** A print with real edges. Canvas wraps the photo around its sides, a panel
 *  shows its board and paper has a white border. Turn it with a CSS transform
 *  inside an element that has a perspective. See Tilt. */
export function Print3D({
  src,
  alt = "",
  material,
  sizes,
  priority,
  onReady,
  className,
  style,
}: {
  src: string;
  alt?: string;
  material: Material;
  sizes: string;
  priority?: boolean;
  onReady?: () => void;
  /** Sets the size, for example an aspect ratio and a width. */
  className?: string;
  style?: CSSProperties;
}) {
  const side = (name: string) => (
    <span key={name} aria-hidden className={`p3-side p3-${name}`}>
      {material === "canvas" && (
        <Photo src={src} alt="" sizes={sizes} className="size-full" />
      )}
    </span>
  );
  return (
    <span
      className={cn("p3", className)}
      data-material={material}
      style={style}
    >
      <span aria-hidden className="p3-shadow" />
      {material !== "paper" && ["left", "right", "top", "bottom"].map(side)}
      <span className="p3-front">
        <Photo
          src={src}
          alt={alt}
          sizes={sizes}
          priority={priority}
          onReady={onReady}
          className="size-full"
        />
        <span aria-hidden className="p3-light" />
      </span>
    </span>
  );
}

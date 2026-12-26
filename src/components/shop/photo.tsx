"use client";

import { PhotoIcon } from "@heroicons/react/24/outline";
import Image, { type ImageProps } from "next/image";
import { useState, type CSSProperties } from "react";
import { cn } from "@/lib/utils";

/** A photo that holds its place with a skeleton, then fades in.
 *  Give the wrapper its size through className. */
export function Photo({
  src,
  alt,
  onReady,
  className,
  style,
  imageClassName,
  skeleton = true,
  ...props
}: Omit<ImageProps, "src" | "fill" | "width" | "height" | "style"> & {
  src: string;
  style?: CSSProperties;
  imageClassName?: string;
  skeleton?: boolean;
  onReady?: (size: { width: number; height: number }) => void;
}) {
  const [result, setResult] = useState<{ src: string; ok: boolean }>();
  const state =
    result?.src !== src ? "loading" : result.ok ? "ready" : "failed";
  return (
    <span
      data-state={state}
      className={cn("photo", skeleton && "skeleton", className)}
      style={style}
    >
      <Image
        key={src}
        src={src}
        alt={alt}
        fill
        // Private photos and local files can't go through the image optimizer.
        unoptimized={src.startsWith("blob:") || src.startsWith("/api/")}
        onLoad={({ currentTarget }) => {
          setResult({ src, ok: true });
          onReady?.({
            width: currentTarget.naturalWidth,
            height: currentTarget.naturalHeight,
          });
        }}
        onError={() => setResult({ src, ok: false })}
        className={cn("object-cover", imageClassName)}
        {...props}
      />
      {skeleton && state === "failed" && (
        <PhotoIcon aria-hidden className="photo-missing" />
      )}
    </span>
  );
}

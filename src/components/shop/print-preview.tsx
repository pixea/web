import { cn } from "@/lib/utils";
import { Photo } from "./photo";
import { Print3D, type Material } from "./print-3d";
import { printed, toSize } from "./print";

export type PreviewPhoto = {
  id: string;
  src?: string;
  type?: string;
  width?: number;
  height?: number;
  crop?: { x: number; y: number };
};

/** The customer's own photos in the shape they will be printed in. */
export function PrintPreview({
  photos,
  material,
  size,
  className,
}: {
  photos: PreviewPhoto[];
  material?: Material;
  /** In millimetres. */
  size?: number[];
  className?: string;
}) {
  const shown = photos.slice(0, 2);
  const pile = shown.length > 1;
  return (
    <span
      aria-hidden
      className={cn(
        "relative grid aspect-square shrink-0 self-start place-items-center overflow-hidden rounded-[0.875rem] bg-[var(--surface)]",
        className,
      )}
    >
      {shown.map((photo, i) => {
        const { width, height } = size
          ? printed(photo, toSize(size))
          : { width: photo.width || 3, height: photo.height || 2 };
        const fill = pile ? 56 : 76;
        const box = {
          aspectRatio: width / height,
          width: (width >= height ? fill : (fill * width) / height) + "%",
          ...(pile && {
            transform: `translate(${i ? 18 : -18}%, ${i ? 20 : -20}%) rotate(${i ? 5 : -5}deg)`,
          }),
        };
        const look = cn(
          "[grid-area:1/1] shadow-md",
          pile && "border-2 border-white",
        );
        if (material && photo.src)
          return (
            <Print3D
              key={photo.id}
              src={photo.src}
              sizes="240px"
              material={material}
              className="catalog-print"
              style={box}
            />
          );
        return photo.src ? (
          <Photo
            key={photo.id}
            src={photo.src}
            alt=""
            sizes="240px"
            position={photo.crop}
            className={look}
            style={box}
          />
        ) : (
          <span
            key={photo.id}
            className={cn(
              look,
              "grid place-items-center bg-white text-xs font-semibold text-[#14161c]",
            )}
            style={box}
          >
            {photo.type}
          </span>
        );
      })}
    </span>
  );
}

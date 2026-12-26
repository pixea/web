import { PhotoIcon } from "@heroicons/react/24/outline";
import type { CSSProperties } from "react";
import { Photo } from "./photo";

const tilt = ["-rotate-6", "rotate-3", "-rotate-1"];

function Sheet({ src, ...props }: { src?: string; className: string; style: CSSProperties }) {
  return src ? (
    <Photo src={src} alt="" sizes="80px" {...props} />
  ) : (
    <span {...props} className={"photo bg-[var(--surface)] " + props.className}>
      <PhotoIcon className="photo-missing" />
    </span>
  );
}

/** Up to three of an item's photos, stacked like prints. */
export function PrintPile({ photos }: { photos: { id: string; src?: string }[] }) {
  return (
    <div aria-hidden className="pile relative h-20 w-28 shrink-0">
      {photos.slice(0, 3).map(({ id, src }, index) => (
        <Sheet
          key={id}
          src={src}
          className={`!absolute h-14 w-20 rounded-[2px] border-[3px] border-white shadow-md ${tilt[index]}`}
          style={{ left: 4 + index * 11, top: 8 + index * 4, "--i": index } as CSSProperties}
        />
      ))}
    </div>
  );
}

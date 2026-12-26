import Image from "next/image";
import type { CSSProperties } from "react";

const tilt = ["-rotate-6", "rotate-3", "-rotate-1"];

/** Up to three of an item's photos, stacked like prints. */
export function PrintPile({ photos }: { photos: { id: string; src: string }[] }) {
  return (
    <div aria-hidden className="pile relative h-20 w-28 shrink-0">
      {photos.slice(0, 3).map(({ id, src }, index) => (
        <Image
          key={id}
          src={src}
          alt=""
          width={80}
          height={60}
          unoptimized={src.startsWith("blob:")}
          className={`absolute h-14 w-20 rounded-[2px] border-[3px] border-white object-cover shadow-md ${tilt[index]}`}
          style={{ left: 4 + index * 11, top: 8 + index * 4, "--i": index } as CSSProperties}
        />
      ))}
    </div>
  );
}

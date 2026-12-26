import Image from "next/image";

const tilt = ["-rotate-6", "rotate-3", "-rotate-1"];

/** Up to three of an item's photos, stacked like prints. */
export function PrintPile({ photos }: { photos: { id: string; src: string }[] }) {
  return (
    <div aria-hidden className="relative h-28 w-36 shrink-0">
      {photos.slice(0, 3).map(({ id, src }, index) => (
        <Image
          key={id}
          src={src}
          alt=""
          width={104}
          height={78}
          unoptimized={src.startsWith("blob:")}
          className={`absolute h-[4.875rem] w-[6.5rem] border-4 border-white object-cover shadow-md ${tilt[index]}`}
          style={{ left: 8 + index * 14, top: 14 + index * 4 }}
        />
      ))}
    </div>
  );
}

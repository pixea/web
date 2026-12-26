import { cn } from "@/lib/utils";
import { Photo } from "./photo";

export function ProductTile({
  image,
  name,
  description,
  price,
  className,
}: {
  image: string;
  name: string;
  description: string;
  price: string;
  className?: string;
}) {
  return (
    <span className="group flex h-full flex-col gap-3">
      <Photo
        src={image}
        alt=""
        sizes="(min-width: 768px) 50vw, 100vw"
        className={cn("min-h-44 flex-1 rounded-[1.25rem]", className)}
        imageClassName="tile-image"
      />
      <span className="flex items-baseline justify-between gap-4">
        <span>
          <strong className="block text-lg leading-tight tracking-tight group-hover:underline">
            {name}
          </strong>
          <span className="text-[var(--muted)]">{description}</span>
        </span>
        <span className="shrink-0 font-semibold tabular-nums">{price}</span>
      </span>
    </span>
  );
}

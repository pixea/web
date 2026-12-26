import { PhotoIcon } from "@heroicons/react/24/outline";
import { cn } from "@/lib/utils";
import { Photo } from "./photo";

export function ProductTile({
  image,
  name,
  description,
  price,
  className,
}: {
  image: string | null;
  name: string;
  description?: string;
  price?: string;
  className?: string;
}) {
  return (
    <span className="group flex h-full flex-col gap-3">
      {image ? (
        <Photo
          src={image}
          alt=""
          sizes="(min-width: 768px) 50vw, 100vw"
          className={cn("min-h-44 flex-1 rounded-[1.25rem]", className)}
          imageClassName="tile-image"
        />
      ) : (
        <span
          className={cn(
            "relative block min-h-44 flex-1 rounded-[1.25rem] bg-[var(--surface)]",
            className,
          )}
        >
          <PhotoIcon aria-hidden className="photo-missing" />
        </span>
      )}
      <span className="flex items-baseline justify-between gap-4">
        <span className="min-w-0 break-words">
          <strong className="block text-lg leading-tight tracking-tight group-hover:underline">
            {name}
          </strong>
          {description && (
            <span className="line-clamp-2 text-[var(--muted)]">{description}</span>
          )}
        </span>
        {price && (
          <span className="shrink-0 font-semibold tabular-nums">{price}</span>
        )}
      </span>
    </span>
  );
}

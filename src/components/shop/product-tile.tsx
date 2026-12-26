import Image from "next/image";
import { cn } from "@/lib/utils";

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
      <span
        className={cn(
          "relative block min-h-44 flex-1 overflow-hidden rounded-[1.25rem] bg-[var(--surface)]",
          className,
        )}
      >
        <Image
          src={image}
          alt=""
          fill
          sizes="(min-width: 768px) 50vw, 100vw"
          className="object-cover motion-safe:transition-transform motion-safe:duration-700 motion-safe:ease-out motion-safe:group-hover:scale-[1.04]"
        />
      </span>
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

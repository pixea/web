import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";
import { Link } from "@/i18n/navigation";
import type { Size } from "./print";
import { ProductTile } from "./product-tile";

export type Tile = {
  id: string;
  name: string;
  description?: string;
  image: string | null;
  price?: string;
  sizes?: Size[];
  href: ComponentProps<typeof Link>["href"];
  onClick?: () => void;
};

export function ProductTiles({ products }: { products: Tile[] }) {
  // With three products the first one gets the big spot.
  const feature = products.length === 3;
  return (
    <ul
      className={cn(
        "grid gap-x-5 gap-y-7",
        products.length > 1 && "sm:grid-cols-2",
        products.length > 4 && "md:grid-cols-3",
        feature && "sm:grid-rows-2",
      )}
    >
      {products.map(({ id, href, onClick, ...product }, index) => (
        <li
          key={id}
          className={cn("min-w-0", feature && index === 0 && "sm:row-span-2")}
        >
          <Link
            prefetch={false}
            href={href}
            onClick={onClick}
            className="block h-full"
          >
            <ProductTile
              {...product}
              className={
                feature
                  ? undefined
                  : products.length === 1
                    ? "aspect-[3/2] flex-none sm:aspect-[5/2]"
                    : "aspect-[3/2] flex-none"
              }
            />
          </Link>
        </li>
      ))}
    </ul>
  );
}

import { ArrowRightIcon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { Photo } from "./photo";
import { materialOf } from "./print-3d";
import { ProductTiles, type Tile } from "./product-tiles";

/** The first products get a story each, any others follow as tiles. */
export function ProductStories({ products }: { products: Tile[] }) {
  const t = useTranslations("Home.stories");
  // The custom picture has no close-up worth filling a screen with.
  const big = products
    .filter(({ image }) => image && !image.endsWith("/custom.jpg"))
    .slice(0, 3);
  const rest = products.filter((product) => !big.includes(product));
  return (
    <>
      {big.length > 0 && (
        <ul className="grid gap-5 md:gap-6">
          {big.map(({ id, image, name, description, price, href, onClick }) => {
            const material = materialOf(image);
            return (
              <li key={id}>
                <Link
                  prefetch={false}
                  href={href}
                  onClick={onClick}
                  className="story group"
                  data-material={material}
                >
                  <span className="story-photo">
                    <Photo
                      src={image!}
                      alt=""
                      sizes="(min-width: 1168px) 720px, (min-width: 768px) 62vw, 100vw"
                      className="size-full"
                      imageClassName="story-image"
                    />
                  </span>
                  <span className="story-text">
                    <span className="font-semibold text-[var(--muted)]">
                      {name}
                    </span>
                    <strong className="story-title">
                      {t(`${material}.title`)}
                    </strong>
                    <span className="line-clamp-4 text-pretty text-[var(--muted)]">
                      {description ?? t(`${material}.text`)}
                    </span>
                    <span className="mt-2 flex flex-wrap items-center gap-x-5 gap-y-2">
                      <span className="btn btn-quiet">
                        {t("more")}
                        <ArrowRightIcon
                          aria-hidden
                          className="size-4 motion-safe:transition-transform motion-safe:group-hover:translate-x-1"
                        />
                      </span>
                      {price && (
                        <span className="text-lg font-semibold tabular-nums">
                          {price}
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
      {rest.length > 0 && (
        <div className={big.length ? "mt-8" : undefined}>
          <ProductTiles products={rest} />
        </div>
      )}
    </>
  );
}

import { useTranslations } from "next-intl";
import { ProductRange } from "./product-range";
import { ProductTiles, type Tile } from "./product-tiles";

const featured = [
  "/products/panel.jpg",
  "/products/canvas.jpg",
  "/products/photo.jpg",
];

export function ProductStories({ products }: { products: Tile[] }) {
  const t = useTranslations("Range");
  const magnets = products.find(({ name }) => /magnet/i.test(name));
  const stories = featured.flatMap((image) =>
    products
      .filter((p) => p !== magnets && p.image === image && p.sizes?.length)
      .slice(0, 1),
  );
  const prints = stories.find(({ image }) => image === "/products/photo.jpg");
  const rest = products.filter(
    (product) => !stories.includes(product) && product !== magnets,
  );
  return (
    <div className="grid gap-6">
      {stories.map((product) => (
        <ProductRange key={product.id} product={product} />
      ))}
      {magnets ? (
        <ProductRange product={magnets} magnet />
      ) : (
        prints && (
          <ProductRange
            magnet
            action={t("ask")}
            product={{
              id: "pixea-photo-magnets",
              name: t("magnets"),
              description: t("magnetText"),
              sizes: prints.sizes,
              image: prints.image,
              href: "/contact",
            }}
          />
        )
      )}
      {rest.length > 0 && <ProductTiles products={rest} />}
    </div>
  );
}

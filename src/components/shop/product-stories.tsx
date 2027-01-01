import { ProductRange } from "./product-range";
import { ProductTiles, type Tile } from "./product-tiles";

const featured = [
  "/products/panel.jpg",
  "/products/canvas.jpg",
  "/products/photo.jpg",
];

export function ProductStories({ products }: { products: Tile[] }) {
  const magnets = products.find(({ name }) => /magnet/i.test(name));
  const stories = featured.flatMap((image) =>
    products.filter((p) => p !== magnets && p.image === image).slice(0, 1),
  );
  const rest = products.filter(
    (product) => !stories.includes(product) && product !== magnets,
  );
  return (
    <div className="product-stories">
      {stories.map((product) => (
        <ProductRange key={product.id} product={product} />
      ))}
      {magnets && <ProductRange product={magnets} magnet />}
      {rest.length > 0 && (
        <div className="col-span-full">
          <ProductTiles products={rest} />
        </div>
      )}
    </div>
  );
}

import { Container } from "@radix-ui/themes";
import { HomeView } from "@/components/shop/home-view";
import { toSize } from "@/components/shop/print";
import { getCatalog } from "@/lib/catalog";
import { getShop } from "@/db/shop";
import { getTiles } from "@/lib/tiles";

export default async function Home() {
  const [products, catalog, details] = await Promise.all([
    getTiles(),
    getCatalog(),
    getShop(),
  ]);
  return (
    <Container className="w-full">
      <HomeView
        details={details}
        products={products}
        sizes={catalog.flatMap(({ size }) =>
          size.options.map(({ dimensions }) => toSize(dimensions)),
        )}
        start="/order"
      />
    </Container>
  );
}

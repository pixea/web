import { Container } from "@radix-ui/themes";
import { HomeView } from "@/components/shop/home-view";
import { toSize } from "@/components/shop/print";
import { getCatalog } from "@/lib/catalog";
import { getTiles } from "@/lib/tiles";

export default async function Home() {
  const [products, catalog] = await Promise.all([getTiles(), getCatalog()]);
  return (
    <Container className="w-full">
      <HomeView
        products={products}
        sizes={catalog.flatMap(({ size }) =>
          size.options.map(({ dimensions }) => toSize(dimensions)),
        )}
        start={products.length === 1 ? products[0].href : "/order/selection"}
      />
    </Container>
  );
}

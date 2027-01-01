import { Container } from "@radix-ui/themes";
import { HomeView } from "@/components/shop/home-view";
import { getShop } from "@/db/shop";
import { getTiles } from "@/lib/tiles";

export default async function Home() {
  const [products, details] = await Promise.all([getTiles(), getShop()]);
  return (
    <Container className="w-full">
      <HomeView details={details} products={products} start="/order" />
    </Container>
  );
}

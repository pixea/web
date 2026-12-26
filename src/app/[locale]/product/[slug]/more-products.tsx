import { getTranslations } from "next-intl/server";
import { ProductTiles } from "@/components/shop/product-tiles";
import { getTiles } from "@/lib/tiles";

export default async function MoreProducts({ except }: { except: string }) {
  const products = (await getTiles())
    .filter(({ id }) => id !== except)
    .map((tile) => ({ ...tile, description: undefined }));
  if (!products.length) return null;
  const t = await getTranslations("Shop");
  return (
    <section className="border-t border-[var(--line)] py-8">
      <h2 className="section">{t("related")}</h2>
      <ProductTiles products={products} />
    </section>
  );
}

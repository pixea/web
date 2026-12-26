import { getTranslations } from "next-intl/server";
import ProductList from "@/components/product-list";
import { getCatalog } from "@/lib/catalog";

export default async function MoreProducts({ except }: { except?: string }) {
  const list = (await getCatalog()).filter(({ id }) => id !== except);
  if (!list.length) return null;
  const t = await getTranslations("Shop");
  return (
    <section className="border-t border-gray-6 py-7">
      <h2 className="mb-5 text-2xl font-bold tracking-tight">
        {except ? t("related") : t("products")}
      </h2>
      <ProductList products={list} />
    </section>
  );
}

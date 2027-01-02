import { Action, PageHeading } from "@/components/workspace-ui";
import { can } from "@/lib/acl";
import { Link } from "@/i18n/navigation";
import { productImage } from "@/lib/catalog";
import { Container } from "@radix-ui/themes";
import { getLocale, getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { auth } from "@/auth";
import getDb from "@/db";
import { products as table } from "@/db/schema";
import type { Locales } from "@/i18n/locales";
import { inCarts, productSales, shopOrder } from "@/shop/products/order";
import { productGaps, unitPrice } from "@/shop/products/prices";
import { readPreferences } from "@/shop/settings/preferences";
import ProductCards from "./cards";

export default async function ProductsPage() {
  const locale = (await getLocale()) as Locales;
  if (!can((await auth())?.user, "backOffice"))
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/products`)}`);
  const t = await getTranslations("Products");
  const db = getDb();
  const [products, sales, { margin }, carts] = await Promise.all([
    db
      .select()
      .from(table)
      .orderBy(...shopOrder),
    productSales(db.$client),
    readPreferences(db.$client),
    inCarts(db.$client),
  ]);
  return (
    <Container className="w-full" mt="5">
      <PageHeading title={t("title")}>
        <Action kind="main" asChild>
          <Link href={{ pathname: "/products/[id]", params: { id: "new" } }}>
            {t("add")}
          </Link>
        </Action>
      </PageHeading>
      <ProductCards
        key={products.map(({ id, updated }) => id + updated).join()}
        limits={margin}
        products={products.map((product) => {
          const sizes = product.size.options ?? [];
          const units = sizes.map((_, i) => unitPrice(product, i));
          const prices = units.flatMap(({ cents }) => cents ?? []);
          const common = Math.max(
            0,
            sizes.findIndex((size) => size.common),
          );
          const { cents, cost } = units[common] ?? {};
          return {
            id: product.id,
            updated: product.updated,
            name: product.name[locale] || product.name.sk || product.name.en,
            image: productImage(product.image),
            visible: product.status === "active",
            sizes: sizes.length,
            from: prices.length ? Math.min(...prices) : undefined,
            several: new Set(prices).size > 1,
            sold: sales[product.id]?.pieces ?? 0,
            carts: carts[product.id] ?? 0,
            margin:
              cents && cost !== undefined ? (cents - cost) / cents : undefined,
            gaps: productGaps(product),
          };
        })}
      />
    </Container>
  );
}

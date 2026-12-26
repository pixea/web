import { Container } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getTiles } from "@/lib/tiles";
import ProductChoice from "./product";

export default async function OrderItemSelectionPage() {
  const [t, help, products] = await Promise.all([
    getTranslations("OrderItemSelection"),
    getTranslations("OrderItem"),
    getTiles(),
  ]);

  return (
    <Container className="w-full" mt="4">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h1>{t("title")}</h1>
        <Link
          href={{ pathname: "/order", query: { bag: 1 } }}
          className="text-link justify-end"
        >
          {t("back")}
        </Link>
      </div>
      {!products.length && (
        <p>
          {help("unavailable")}{" "}
          <Link href="/contact" className="text-link">
            {help("contact")}
          </Link>
        </p>
      )}
      <ul className="grid gap-x-5 gap-y-7 sm:grid-cols-2 md:grid-cols-3">
        {products.map(({ id, name, description, image, price }) => (
          <li key={id} className="min-w-0">
            <ProductChoice id={id} tile={{ name, description, image, price }} />
          </li>
        ))}
      </ul>
    </Container>
  );
}

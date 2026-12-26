import { Button, Container } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import { ArrowUpTrayIcon } from "@heroicons/react/24/outline";
import { Link } from "@/i18n/routing";
import { getCatalog } from "@/lib/catalog";
import { PrintPair } from "@/components/print-pair";
import MoreProducts from "./product/[slug]/more-products";

export default async function Home() {
  const [t, products] = await Promise.all([
    getTranslations("Shop"),
    getCatalog(),
  ]);
  const canOrder = products.length > 0;
  return (
    <Container className="w-full">
      <section className="grid items-center gap-4 py-6 sm:grid-cols-2 sm:gap-7 sm:py-12 md:py-14">
        <div>
          <h1 className="text-[clamp(1.875rem,9.3vw,3rem)] font-bold tracking-[-.05em] leading-[1.08] sm:text-[clamp(2rem,4.6vw,3.8rem)]">
            {canOrder ? (
              <>
                {t("frame")}
                <br />
                <span className="text-blue-11">{t("gift")}</span>
              </>
            ) : (
              t("title")
            )}
          </h1>
          <p className="mt-4 max-w-sm text-pretty leading-relaxed sm:text-lg text-gray-11">
            {canOrder ? t("intro") : t("closed")}
          </p>
          <Button size="4" mt="5" asChild>
            <Link prefetch={false} href={canOrder ? "/order" : "/contact"}>
              {canOrder && <ArrowUpTrayIcon aria-hidden className="size-5" />}
              {canOrder ? t("start") : t("contact")}
            </Link>
          </Button>
        </div>
        <PrintPair />
      </section>
      <MoreProducts />
    </Container>
  );
}

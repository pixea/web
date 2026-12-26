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
      <section className="grid items-center gap-6 py-7 sm:grid-cols-2 sm:gap-8 sm:py-14 md:py-20">
        <div>
          <h1 className="text-[clamp(2rem,7.8vw,3rem)] font-semibold tracking-[-.045em] leading-[1.08] sm:text-[clamp(2rem,4.7vw,4.1rem)]">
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
          <p className="mt-5 max-w-sm text-lg leading-relaxed text-gray-11">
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

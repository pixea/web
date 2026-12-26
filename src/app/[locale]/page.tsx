import { Button, Container } from "@radix-ui/themes";
import { getTranslations } from "next-intl/server";
import Image from "next/image";
import { Link } from "@/i18n/routing";
import { getCatalog } from "@/lib/catalog";
import MoreProducts from "./product/[slug]/more-products";

export default async function Home() {
  const [t, products] = await Promise.all([
    getTranslations("Shop"),
    getCatalog(),
  ]);
  const canOrder = products.length > 0;
  return (
    <Container className="w-full">
      <section className="grid items-center gap-8 pb-10 pt-6 sm:grid-cols-2 sm:gap-12 sm:py-16 md:py-20">
        <div>
          <h1 className="text-balance text-5xl font-semibold leading-tight tracking-tight md:text-7xl">
            {t("title")}
          </h1>
          <p className="mt-4 max-w-md text-lg leading-relaxed text-gray-11 md:text-xl">
            {canOrder ? t("intro") : t("closed")}
          </p>
          <Button size="4" mt="5" asChild>
            <Link prefetch={false} href={canOrder ? "/order" : "/contact"}>
              {canOrder ? t("start") : t("contact")}
            </Link>
          </Button>
        </div>
        <div className="bg-blue-3 px-[11%] py-[10%]">
          <Image
            src="/family.jpg"
            width={900}
            height={600}
            alt=""
            preload
            sizes="(min-width: 768px) 460px, 85vw"
            className="w-full rotate-3 border-[9px] border-white shadow-lg"
          />
        </div>
      </section>
      <MoreProducts />
    </Container>
  );
}

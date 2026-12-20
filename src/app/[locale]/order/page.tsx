import { studioForSite } from "@/studios/server";
import { Link } from "@/i18n/routing";
import { Button, Flex, Heading, Text, Container } from "@radix-ui/themes";
import OrderItems from "./items";
import { PlusIcon } from "@heroicons/react/24/solid";
import { getLocale, getTranslations } from "next-intl/server";
import { currentCart } from "@/db/cart";
import { bag, catalog, customer, visibleBag } from "@/shop/bag";
import { merchant } from "@/shop/payment";
import { rates, reward } from "@/shop/delivery";
import { redirect } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import Checkout from "./checkout";

export default async function OrderPage({
  searchParams,
}: {
  searchParams: Promise<{ productId?: string; step?: string }>;
}) {
  const { productId, step } = await searchParams;
  const locale = (await getLocale()) as Locales;
  const t = await getTranslations("Order");
  const [{ email, user, reduction }, products, cart, studio] =
    await Promise.all([customer(), catalog(), currentCart(), studioForSite()]);
  if (productId && products.some((p) => p.id === productId)) {
    return redirect({
      locale,
      href: {
        pathname: "/order/item/[id]",
        params: { id: crypto.randomUUID() },
        query: { productId },
      },
    });
  }
  const rows = visibleBag(await bag(cart.content, products, reduction));
  if (step === "checkout" && rows.length && rows.every((r) => r.quote?.ready)) {
    return (
      <Checkout
        bag={rows}
        locale={locale}
        signedIn={!!user}
        canSignIn={!studio}
        saved={{
          email: user?.email ?? "",
          name: user?.name ?? "",
          phone: user?.phone ?? "",
          ...user?.address,
        }}
        transfer={!!merchant()}
        rates={rates()}
        percent={(await reward(email))?.percent ?? 0}
      />
    );
  }

  return (
    <Container className="w-full" mt="6" mb="6">
      <Flex
        direction="row"
        justify="between"
        align="center"
        gap="4"
        wrap="wrap"
      >
        <Heading size="8">{t("title")}</Heading>

        <Button
          asChild
          color="blue"
          variant={rows.length ? "solid" : "soft"}
          size="3"
        >
          <Link
            prefetch={false}
            href="/order/selection"
            className="flex items-center gap-1.5"
          >
            <PlusIcon className="size-4" />
            {t("add")} <Text className="hidden xs:block">{t("item")}</Text>
          </Link>
        </Button>
      </Flex>

      <Flex direction="column" gap="6" align="center" width="full" mt="6">
        <OrderItems
          rows={rows}
          productId={products[0]?.id}
          signedIn={!!user}
          canSignIn={!studio}
        />
      </Flex>
    </Container>
  );
}

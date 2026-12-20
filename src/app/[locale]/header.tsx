import { Container, Flex } from "@radix-ui/themes";

import { auth } from "@/auth";

// Mobile and desktop navigation
import MobileNavigation from "@/components/mobile-menu/nav";
import DesktopNavigation from "@/components/desktop-menu/nav";
import { getCurrentCartItemCountAction } from "@/hooks/useCart/actions";

import { catalog } from "@/shop/bag";
import { getLocale, getTranslations } from "next-intl/server";
import type { Locales } from "@/i18n/locales";

type Entry = { name: string; href: string };
export type MenuItem = Entry | { name: string; items: Entry[] };

const Header = async () => {
  const [session, cartItemCount, products, t] = await Promise.all([
    auth(),
    getCurrentCartItemCountAction(),
    catalog(),
    getTranslations("Header"),
  ]);
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const entries = products.map((p) => ({
    name: p.name[locale],
    href: (sk ? "/sk/produkt/" : "/en/product/") + p.slug[locale],
  }));
  const menu: MenuItem[] = [...entries.slice(0, 3)];
  if (entries.length > 3)
    menu.push({ name: t("items.other"), items: entries.slice(3) });
  menu.push(
    { name: t("items.about"), href: sk ? "/sk/o-nas" : "/en/about" },
    { name: t("items.contact"), href: sk ? "/sk/kontakt" : "/en/contact" },
  );

  return (
    <Flex
      position="sticky"
      top="0"
      direction="row"
      justify="between"
      align="center"
      gap="3"
      p="4"
      className="bg-gray-2 z-10"
      asChild
    >
      <header>
        <Container className="w-full">
          <MobileNavigation
            items={menu}
            session={session}
            cartItemCount={cartItemCount}
          />

          <DesktopNavigation
            items={menu}
            session={session}
            cartItemCount={cartItemCount}
          />
        </Container>
      </header>
    </Flex>
  );
};

export default Header;

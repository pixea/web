import { Container } from "@radix-ui/themes";
import type { Session } from "next-auth";
import { getLocale } from "next-intl/server";
import { auth } from "@/auth";
import { accountRoles, type AccountRole } from "@/components/account-role";
import { readPage } from "@/components/shop-info";
import MobileNavigation from "@/components/mobile-menu/nav";
import DesktopNavigation from "@/components/desktop-menu/nav";
import { getCurrentCartItemCountAction } from "@/shop/cart/actions";
import type { Locales } from "@/i18n/locales";
import { getCatalog, hasListing } from "@/lib/catalog";
import { getTiles } from "@/lib/tiles";
import { StaffNav } from "@/components/staff-nav";
import { rewardTestsEnabled } from "@/shop/rewards";
import { photographer } from "@/studios/server";

export type NavigationProps = {
  products: {
    name: string;
    slug: string;
    translatedSlug?: string;
    description?: string;
    image: string | null;
    price?: string;
  }[];
  hasAbout: boolean;
  session: Session | null;
  accountRole: AccountRole[];
  cartItemCount: number;
};

export default async function Header() {
  const [session, studio, cartItemCount, catalog, tiles, about, locale] =
    await Promise.all([
      auth(),
      photographer(),
      getCurrentCartItemCountAction(),
      getCatalog(),
      // A broken product must not take the header down with it.
      getTiles().catch(() => []),
      readPage("about"),
      getLocale() as Promise<Locales>,
    ]);
  const other = locale === "en" ? "sk" : "en";
  const navigation: NavigationProps = {
    products: catalog.map(({ name, slug }, index) => ({
      name: name[locale],
      slug: slug[locale],
      translatedSlug: hasListing({ name, slug }, other)
        ? slug[other]
        : undefined,
      description: tiles[index]?.description,
      image: tiles[index]?.image ?? null,
      price: tiles[index]?.price,
    })),
    hasAbout: !!about,
    session: session && {
      expires: session.expires,
      user: {
        name: session.user.name,
        email: session.user.email,
        role: session.user.role,
        verified: session.user.verified,
      },
    },
    accountRole: accountRoles(session?.user.role, !!studio),
    cartItemCount,
  };

  return (
    <>
      <header className="sticky top-0 z-10 border-b border-gray-5 bg-gray-1 p-4">
        <Container className="w-full">
          <MobileNavigation {...navigation} />
          <DesktopNavigation {...navigation} />
        </Container>
      </header>
      {session?.user.role === "admin" && (
        <StaffNav rewards={rewardTestsEnabled()} />
      )}
    </>
  );
}

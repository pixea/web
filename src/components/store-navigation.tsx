"use client";

import { ShoppingBagIcon } from "@heroicons/react/24/outline";
import { Badge, Button } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { useParams, useSearchParams } from "next/navigation";
import type { NavigationProps } from "@/app/[locale]/header";
import { Link, usePathname } from "@/i18n/routing";

export function LanguageLink({ products }: Pick<NavigationProps, "products">) {
  const locale = useLocale() === "en" ? "sk" : "en";
  const pathname = usePathname();
  const params = useParams();
  const search = useSearchParams();
  const target = () => {
    switch (pathname) {
      case "/product/[slug]": {
        const slug = products.find(
          (item) => item.slug === params.slug,
        )?.translatedSlug;
        return slug ? ({ pathname, params: { slug } } as const) : "/";
      }
      case "/order/item/[id]":
        return {
          pathname,
          params: { id: String(params.id) },
          query: { productId: search.get("productId") ?? undefined },
        } as const;
      case "/order":
        return {
          pathname,
          query: { bag: search.get("bag") ?? undefined },
        } as const;
      case "/":
      case "/about":
      case "/contact":
      case "/order/selection":
      case "/design":
      case "/design/home":
      case "/design/photos":
      case "/design/order":
      case "/design/delivery":
      case "/design/check":
        return pathname;
      default:
        return null;
    }
  };
  const href = target();
  return (
    href && (
      <Link
        href={href}
        locale={locale}
        lang={locale}
        aria-label={locale === "en" ? "EN · English" : "SK · Slovenčina"}
        className="inline-flex min-h-10 min-w-9 items-center justify-center text-sm font-semibold text-gray-11 hover:underline"
      >
        {locale.toUpperCase()}
      </Link>
    )
  );
}

export function OrderLink({
  products,
  cartItemCount,
}: Pick<NavigationProps, "products" | "cartItemCount">) {
  const t = useTranslations("Header");
  if (!products.length && !cartItemCount) return null;
  return (
    <Button
      variant="soft"
      size="3"
      className="font-semibold max-[359px]:px-2 max-[359px]:gap-1"
      asChild
    >
      <Link
        href={
          cartItemCount ? { pathname: "/order", query: { bag: "1" } } : "/order"
        }
        prefetch={false}
      >
        <ShoppingBagIcon aria-hidden className="size-5" />
        {cartItemCount ? (
          <span className="max-[359px]:sr-only">{t("openOrder")}</span>
        ) : (
          t("order")
        )}
        {cartItemCount > 0 && (
          <Badge variant="solid" radius="full">
            {cartItemCount}
          </Badge>
        )}
      </Link>
    </Button>
  );
}

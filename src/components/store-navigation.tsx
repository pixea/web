"use client";

import {
  CheckIcon,
  ChevronDownIcon,
  GlobeAltIcon,
  ShoppingBagIcon,
} from "@heroicons/react/24/outline";
import { Button, DropdownMenu } from "@radix-ui/themes";
import { useLocale, useTranslations } from "next-intl";
import { useParams, useSearchParams } from "next/navigation";
import type { NavigationProps } from "@/app/[locale]/header";
import type { Locales } from "@/i18n/locales";
import { Link } from "@/i18n/navigation";
import { routing, usePathname } from "@/i18n/routing";

const languages = { sk: "Slovenčina", en: "English" };

/** Shows the language in use and offers every language by its own name. */
export function LanguageMenu({ products }: Pick<NavigationProps, "products">) {
  const t = useTranslations("Header");
  const current = useLocale() as Locales;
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
      case "/terms":
      case "/privacy":
      case "/delivery":
      case "/auth":
      case "/auth/verify":
      case "/order/selection":
        return pathname;
      default:
        // Every other page keeps its place too. An unknown address goes home.
        return Object.hasOwn(routing.pathnames, pathname)
          ? ({ pathname, params } as unknown as "/")
          : "/";
    }
  };
  const href = target();
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger>
        <button
          type="button"
          aria-label={`${t("language")}: ${languages[current]}`}
          className="group/language inline-flex min-h-11 items-center gap-1.5 rounded-xl px-1.5 text-[0.9375rem] font-medium hover:bg-[var(--surface)] max-[359px]:gap-1 max-[359px]:px-0"
        >
          <GlobeAltIcon aria-hidden className="size-5 max-[399px]:hidden" />
          {current.toUpperCase()}
          <ChevronDownIcon
            aria-hidden
            className="size-3.5 motion-safe:transition-transform group-data-[state=open]/language:rotate-180"
          />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content align="end" size="2" className="min-w-52">
        <DropdownMenu.Label className="!text-[var(--muted)]">
          {t("language")}
        </DropdownMenu.Label>
        {(Object.keys(languages) as Locales[]).map((locale) => (
          <DropdownMenu.Item
            key={locale}
            asChild
            className="!h-11 !text-base data-[current=true]:font-semibold"
          >
            <Link
              href={href}
              locale={locale}
              lang={locale}
              aria-current={locale === current || undefined}
              data-current={locale === current}
            >
              <span className="w-7 text-sm font-semibold">
                {locale.toUpperCase()}
              </span>
              {languages[locale]}
              {locale === current && (
                <CheckIcon aria-hidden className="ml-auto size-5" />
              )}
            </Link>
          </DropdownMenu.Item>
        ))}
      </DropdownMenu.Content>
    </DropdownMenu.Root>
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
          <span className="count" data-long={cartItemCount > 99 || undefined}>
            {cartItemCount > 99 ? "99+" : cartItemCount}
          </span>
        )}
      </Link>
    </Button>
  );
}

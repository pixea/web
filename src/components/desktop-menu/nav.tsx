"use client";

import { Flex } from "@radix-ui/themes";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { NavigationProps } from "@/app/[locale]/header";
import { Link } from "@/i18n/navigation";
import { LanguageMenu, OrderLink } from "../store-navigation";
import Personalized from "./personalized";
import { ProductsMenu } from "./products";

export default function DesktopNavigation(props: NavigationProps) {
  const t = useTranslations("Header");
  return (
    <Flex align="center" justify="between" className="hidden w-full md:flex">
      <Link
        href="/"
        aria-label={t("home")}
        className="flex min-h-11 items-center"
      >
        <Image
          src="/brand/logo-light.svg"
          alt="Pixea"
          width={112}
          height={44}
          className="block dark:hidden"
        />
        <Image
          src="/brand/logo-dark.svg"
          alt="Pixea"
          width={112}
          height={44}
          className="hidden dark:block"
        />
      </Link>
      <nav className="flex items-center gap-6 font-medium lg:gap-8">
        {!!props.products.length && (
          <>
            <ProductsMenu products={props.products} />
            <Link
              className="flex min-h-11 items-center underline-offset-4 hover:underline"
              href={{ pathname: "/", hash: "how" }}
            >
              {t("help.how")}
            </Link>
          </>
        )}
        {props.hasAbout && (
          <Link
            className="flex min-h-11 items-center hover:underline"
            href="/about"
          >
            {t("items.about")}
          </Link>
        )}
        <Link
          className="flex min-h-11 items-center hover:underline"
          href="/contact"
        >
          {t("items.contact")}
        </Link>
      </nav>
      <Flex align="center" gap="3">
        <LanguageMenu products={props.products} />
        <Personalized session={props.session} />
        <OrderLink {...props} />
      </Flex>
    </Flex>
  );
}

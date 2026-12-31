"use client";

import { Flex } from "@radix-ui/themes";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { NavigationProps } from "@/app/[locale]/header";
import { Link } from "@/i18n/navigation";
import { DashboardLink, LanguageMenu, OrderLink } from "../store-navigation";
import Personalized from "./personalized";
import { ProductsMenu } from "./products";

export default function DesktopNavigation(props: NavigationProps) {
  const t = useTranslations("Header");
  return (
    <Flex align="center" justify="between" className="hidden w-full md:flex">
      <div className="flex items-center gap-2 lg:gap-6">
        <Link
          href="/"
          aria-label={t("home")}
          className="flex min-h-11 shrink-0 items-center"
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
        <nav className="flex items-center gap-0.5 lg:gap-2">
          {!!props.products.length && (
            <>
              <ProductsMenu products={props.products} />
              <Link className="nav-item" href={{ pathname: "/", hash: "how" }}>
                {t("help.how")}
              </Link>
            </>
          )}
          {props.hasAbout && (
            <Link className="nav-item" href="/about">
              {t("items.about")}
            </Link>
          )}
          <Link className="nav-item" href="/contact">
            {t("items.contact")}
          </Link>
        </nav>
      </div>
      <div className="flex items-center gap-0.5 lg:gap-2">
        <LanguageMenu products={props.products} />
        <Personalized session={props.session} role={props.accountRole} />
        <OrderLink {...props} />
        <DashboardLink session={props.session} />
      </div>
    </Flex>
  );
}

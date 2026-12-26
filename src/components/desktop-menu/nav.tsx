"use client";

import { Button, DropdownMenu, Flex } from "@radix-ui/themes";
import Image from "next/image";
import { useTranslations } from "next-intl";
import type { NavigationProps } from "@/app/[locale]/header";
import { Link } from "@/i18n/navigation";
import { LanguageLink, OrderLink } from "../store-navigation";
import Personalized from "./personalized";

export default function DesktopNavigation(props: NavigationProps) {
  const t = useTranslations("Header");
  return (
    <Flex align="center" justify="between" className="hidden w-full md:flex">
      <Link href="/" aria-label={t("home")} className="flex min-h-11 items-center">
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
      <nav className="flex items-center gap-8 font-medium">
        {!!props.products.length && (
          <DropdownMenu.Root>
            <DropdownMenu.Trigger>
              <Button variant="ghost" color="gray" size="3" highContrast>
                {t("items.products")} <DropdownMenu.TriggerIcon />
              </Button>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content>
              {props.products.map(({ name, slug }) => (
                <DropdownMenu.Item key={slug} asChild>
                  <Link
                    prefetch={false}
                    href={{ pathname: "/product/[slug]", params: { slug } }}
                  >
                    {name}
                  </Link>
                </DropdownMenu.Item>
              ))}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
        )}
        {props.hasAbout && (
          <Link className="flex min-h-11 items-center hover:underline" href="/about">
            {t("items.about")}
          </Link>
        )}
        <Link className="flex min-h-11 items-center hover:underline" href="/contact">
          {t("items.contact")}
        </Link>
      </nav>
      <Flex align="center" gap="3">
        <LanguageLink products={props.products} />
        <Personalized session={props.session} />
        <OrderLink {...props} />
      </Flex>
    </Flex>
  );
}

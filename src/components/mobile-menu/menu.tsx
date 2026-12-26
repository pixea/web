"use client";

import { useState } from "react";
import { Button, Theme } from "@radix-ui/themes";
import { Bars3Icon } from "@heroicons/react/24/outline";
import { useTranslations } from "next-intl";
import type { NavigationProps } from "@/app/[locale]/header";
import themeConfig from "@/app/_themes/config";
import {
  Sheet,
  SheetContent,
  SheetTitle,
  SheetTrigger,
} from "@/components/sheet";
import { Link } from "@/i18n/navigation";
import useAuthUrl from "@/hooks/useAuthUrl";
import MobileAccountMenu from "./account";

export default function MobileMenu({
  session,
  products,
  hasAbout,
}: NavigationProps) {
  const t = useTranslations("Header");
  const authUrl = useAuthUrl();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild>
        <Button
          aria-label={t("menu")}
          variant="outline"
          color="gray"
          size="3"
          className="p-2"
        >
          <Bars3Icon className="size-6" />
        </Button>
      </SheetTrigger>
      <SheetContent
        closeLabel={t("close")}
        aria-describedby={undefined}
        className="w-full xs:w-96 text-gray-12"
      >
        <SheetTitle className="text-2xl font-semibold">{t("menu")}</SheetTitle>
        <Theme {...themeConfig} hasBackground={false}>
          <nav className="mt-6 flex flex-col text-lg font-medium break-words [&>a]:py-3 [&>a:hover]:text-blue-11">
            {products.map(({ name, slug }) => (
              <Link
                key={slug}
                prefetch={false}
                onClick={close}
                href={{ pathname: "/product/[slug]", params: { slug } }}
              >
                {name}
              </Link>
            ))}
            {hasAbout && (
              <Link href="/about" onClick={close}>
                {t("items.about")}
              </Link>
            )}
            <Link href="/contact" onClick={close}>
              {t("items.contact")}
            </Link>
            <hr className="my-4 border-gray-6" />
            {session ? (
              <MobileAccountMenu session={session} onInteraction={close} />
            ) : (
              <Link href={authUrl} onClick={close}>
                {t("login")}
              </Link>
            )}
          </nav>
        </Theme>
      </SheetContent>
    </Sheet>
  );
}

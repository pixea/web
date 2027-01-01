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
import { MaterialIcon } from "@/components/shop/material-icon";
import { Photo } from "@/components/shop/photo";
import { materialOf } from "@/components/shop/print-3d";
import { Link } from "@/i18n/navigation";
import useAuthUrl from "@/hooks/useAuthUrl";
import MobileAccountMenu from "./account";

export default function MobileMenu({
  session,
  accountRole,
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
          className="!w-[var(--control)] !p-0"
        >
          <Bars3Icon className="size-6" />
        </Button>
      </SheetTrigger>
      <SheetContent
        closeLabel={t("close")}
        aria-describedby={undefined}
        className="!w-full text-gray-12 xs:!w-96"
      >
        <SheetTitle className="text-2xl font-semibold">{t("menu")}</SheetTitle>
        <Theme {...themeConfig} hasBackground={false}>
          <nav className="mt-6 flex flex-col text-lg font-medium break-words [&>a]:py-3 [&>a:hover]:text-blue-11">
            {products.map(({ name, slug, image, price }) => (
              <Link
                key={slug}
                prefetch={false}
                onClick={close}
                href={{ pathname: "/product/[slug]", params: { slug } }}
                className="flex items-center gap-4"
              >
                {image ? (
                  <Photo
                    src={image}
                    alt=""
                    sizes="72px"
                    className="h-12 w-[4.5rem] shrink-0 rounded-xl"
                  />
                ) : (
                  <span className="flex h-12 w-[4.5rem] shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--link)]">
                    <MaterialIcon
                      material={materialOf(image, name)}
                      className="size-6"
                    />
                  </span>
                )}
                <span className="min-w-0">
                  <span className="block">{name}</span>
                  {price && (
                    <span className="block text-[0.9375rem] font-normal text-[var(--muted)]">
                      {price}
                    </span>
                  )}
                </span>
              </Link>
            ))}
            {products.length > 0 && (
              <>
                <hr className="my-3 border-gray-6" />
                <Link
                  href={{ pathname: "/", hash: "how" }}
                  onClick={close}
                  className="py-3 hover:text-blue-11"
                >
                  {t("help.how")}
                </Link>
              </>
            )}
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
              <MobileAccountMenu
                session={session}
                role={accountRole}
                onInteraction={close}
              />
            ) : (
              <div className="flex flex-col gap-3 py-1">
                <p className="text-base font-semibold">{t("guestAccount")}</p>
                <p className="text-[0.9375rem] font-normal text-[var(--muted)]">
                  {t("guestAccountHint")}
                </p>
                <Link
                  href={authUrl}
                  onClick={close}
                  className="btn btn-quiet w-full"
                >
                  {t("login")}
                </Link>
              </div>
            )}
          </nav>
        </Theme>
      </SheetContent>
    </Sheet>
  );
}

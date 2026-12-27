"use client";

import {
  ArrowRightIcon,
  ArrowsPointingOutIcon,
  ChatBubbleLeftRightIcon,
  ChevronDownIcon,
  ListBulletIcon,
} from "@heroicons/react/24/outline";
import * as Popover from "@radix-ui/react-popover";
import { useTranslations } from "next-intl";
import { useState } from "react";
import type { NavigationProps } from "@/app/[locale]/header";
import { MaterialIcon } from "@/components/shop/material-icon";
import { Photo } from "@/components/shop/photo";
import { materialOf } from "@/components/shop/print-3d";
import { Link } from "@/i18n/navigation";

/** Every product with its picture, across the full width of the page. */
export function ProductsMenu({ products }: Pick<NavigationProps, "products">) {
  const t = useTranslations("Header");
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const help = [
    [{ pathname: "/", hash: "sizes" }, ArrowsPointingOutIcon, "sizes"],
    [{ pathname: "/", hash: "how" }, ListBulletIcon, "how"],
    ["/contact", ChatBubbleLeftRightIcon, "advice"],
  ] as const;
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className="group/products flex min-h-11 items-center gap-1.5 hover:underline underline-offset-4 data-[state=open]:text-[var(--link)]">
        {t("items.products")}
        <ChevronDownIcon
          aria-hidden
          className="size-4 motion-safe:transition-transform group-data-[state=open]/products:rotate-180"
        />
      </Popover.Trigger>
      <Popover.Content
        aria-label={t("items.products")}
        className="products-menu"
      >
        <div className="mx-auto grid w-full max-w-[1136px] grid-cols-[minmax(0,1fr)_15rem] gap-10 py-8">
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(12.5rem,1fr))] gap-x-5 gap-y-6">
            {products.map(({ slug, name, description, image, price }) => (
              <li key={slug} className="min-w-0">
                <Link
                  prefetch={false}
                  onClick={close}
                  href={{ pathname: "/product/[slug]", params: { slug } }}
                  className="group/item block rounded-2xl"
                >
                  {image ? (
                    <Photo
                      src={image}
                      alt=""
                      sizes="280px"
                      className="aspect-[3/2] w-full rounded-2xl"
                      imageClassName="motion-safe:transition-transform motion-safe:duration-500 motion-safe:group-hover/item:scale-105"
                    />
                  ) : (
                    <span className="flex aspect-[3/2] items-center justify-center rounded-2xl bg-[var(--surface)] text-[var(--link)]">
                      <MaterialIcon
                        material={materialOf(image)}
                        className="size-10"
                      />
                    </span>
                  )}
                  <span className="mt-3 flex items-start gap-2.5">
                    <MaterialIcon
                      material={materialOf(image)}
                      className="size-6 shrink-0 text-[var(--link)]"
                    />
                    <span className="min-w-0 [overflow-wrap:anywhere]">
                      <span className="block font-semibold underline-offset-4 group-hover/item:underline">
                        {name}
                      </span>
                      {description && (
                        <span className="line-clamp-2 text-sm font-normal text-[var(--muted)]">
                          {description}
                        </span>
                      )}
                      {price && (
                        <span className="mt-0.5 block text-sm font-semibold tabular-nums">
                          {price}
                        </span>
                      )}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="flex flex-col border-l border-[var(--line)] pl-8">
            <p className="mb-2 font-semibold">{t("help.title")}</p>
            {help.map(([href, Icon, name]) => (
              <Link
                key={name}
                href={href}
                onClick={close}
                className="flex min-h-11 items-center gap-2.5 font-normal underline-offset-4 hover:underline"
              >
                <Icon
                  aria-hidden
                  className="size-5 shrink-0 text-[var(--link)]"
                />
                {t("help." + name)}
              </Link>
            ))}
            <Link
              href="/order"
              prefetch={false}
              onClick={close}
              className="btn btn-main mt-4"
            >
              {t("order")}
              <ArrowRightIcon aria-hidden className="size-4" />
            </Link>
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  );
}

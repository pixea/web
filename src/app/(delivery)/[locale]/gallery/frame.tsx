import Image from "next/image";
import { ArrowUpRightIcon, GlobeAltIcon } from "@heroicons/react/24/outline";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { homepage, theme } from "@/studios/identity";
import getDb from "@/db";
import { addressLine, loadShop } from "@/lib/shop-details";
import { site, type publicStudio } from "@/studios/server";
import { PixeaLogo } from "./pixea";

type Studio = Awaited<ReturnType<typeof publicStudio>>;

export default async function GalleryFrame({
  locale,
  studio,
  delivery,
  children,
}: {
  locale: Locales;
  studio: Studio;
  delivery?: { id: string; revision: number };
  children: React.ReactNode;
}) {
  const sk = locale === "sk";
  const [{ seller }, { protocol, root, domain }] = await Promise.all([
    loadShop(getDb().$client),
    site(),
  ]);
  const name = studio?.name || (sk ? "Súkromná galéria" : "Private gallery");
  const website = studio?.website && homepage(studio.website);
  const logo = delivery
    ? "/api/gallery/" + delivery.id + "?v=" + delivery.revision + "&logo"
    : "/api/studio/logo";
  return (
    <div
      className={"shop" + (studio?.name ? " studio-theme" : "")}
      style={studio?.name ? theme(studio) : undefined}
    >
      <title>{name}</title>
      <link rel="icon" href={studio?.logo ? logo : "data:,"} />
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-5 sm:px-8">
        <a href="#main" className="sr-only focus:not-sr-only focus:py-3">
          {sk ? "Prejsť na obsah" : "Skip to content"}
        </a>
        <header className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-5 sm:py-8">
          <div className="flex min-w-0 items-center gap-3 sm:gap-4">
            {studio?.logo && (
              <Image
                unoptimized
                src={logo}
                alt=""
                width={100}
                height={56}
                className="max-h-12 w-auto max-w-20 shrink-0 object-contain sm:max-h-14 sm:max-w-28"
              />
            )}
            <div className="min-w-0 break-words">
              <strong className="studio-title block text-2xl leading-tight sm:text-3xl">
                {name}
              </strong>
              {studio?.tagline && (
                <p className="mt-1 text-sm text-gray-11">{studio.tagline}</p>
              )}
            </div>
          </div>
          <div className="flex min-w-0 flex-wrap items-center gap-x-5 text-sm sm:gap-x-8">
            {website && (
              <a
                className="flex min-w-0 items-center gap-1 break-all py-2 text-[var(--link)] hover:underline"
                target="_blank"
                rel="noopener noreferrer"
                href={website}
              >
                {new URL(website).hostname}
                <ArrowUpRightIcon aria-hidden className="size-4 shrink-0" />
              </a>
            )}
            {studio?.phone && (
              <a
                className="py-2 text-[var(--link)] hover:underline"
                href={"tel:" + studio.phone.replace(/[^+\d]/g, "")}
              >
                {studio.phone}
              </a>
            )}
            {delivery && (
              <a
                className="flex items-center gap-1.5 py-2 text-gray-11 hover:underline"
                href={getPathname({
                  locale: sk ? "en" : "sk",
                  href: {
                    pathname: "/gallery/[id]",
                    params: { id: delivery.id },
                  },
                })}
              >
                <GlobeAltIcon aria-hidden className="size-4" />
                {sk ? "English" : "Slovenčina"}
              </a>
            )}
          </div>
        </header>
        <main id="main" tabIndex={-1} className="flex min-w-0 flex-1 flex-col">
          {children}
        </main>
        <footer className="mt-12 flex flex-wrap items-start justify-between gap-x-10 gap-y-4 border-t border-gray-6 py-6 text-sm text-gray-11">
          <div className="grid max-w-xl gap-2">
            <PixeaLogo width={64} />
            <p>
              {sk
                ? "Pixea tlačí fotografie, fotoplátna a panely a doručí ich po celom Slovensku."
                : "Powered by Pixea. We print photos, canvases and panels and deliver them across Slovakia."}
              {studio?.name &&
                (sk
                  ? ` Galériu pripravilo ${studio.name}.`
                  : ` This gallery was prepared by ${studio.name}.`)}
            </p>
            <p>
              {sk ? "Prevádzkuje " : "Operated by "}
              {seller.name}, {addressLine(seller)}, {sk ? "IČO " : "ID "}
              {seller.companyId}
            </p>
          </div>
          <div className="flex flex-wrap gap-x-5 [&_a:hover]:underline [&_a]:py-2">
            {(
              [
                ["/", domain],
                ["/contact", sk ? "Kontakt" : "Contact"],
                ["/terms", sk ? "Obchodné podmienky" : "Terms"],
                ["/privacy", sk ? "Ochrana údajov" : "Privacy"],
              ] as const
            ).map(([href, label]) => (
              <a
                key={href}
                target="_blank"
                rel="noopener"
                href={protocol + root + getPathname({ locale, href })}
              >
                {label}
              </a>
            ))}
          </div>
        </footer>
      </div>
    </div>
  );
}

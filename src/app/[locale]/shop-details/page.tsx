import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import type { Locales } from "@/i18n/locales";
import { getPathname } from "@/i18n/routing";

/** The old address of what is now a part of the settings. */
export default async function ShopDetailsPage() {
  const locale = (await getLocale()) as Locales;
  redirect(getPathname({ locale, href: "/settings" }));
}

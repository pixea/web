import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { publicStudio } from "@/studios/server";
import GalleryFrame from "./frame";
import { Unavailable } from "./open";

export default async function GalleryUnavailable() {
  const locale = (await getLocale()) as Locales;
  return (
    <GalleryFrame locale={locale} studio={await publicStudio()}>
      <Unavailable sk={locale === "sk"} />
    </GalleryFrame>
  );
}

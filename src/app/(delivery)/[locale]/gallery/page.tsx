import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { publicStudio } from "@/studios/server";
import GalleryFrame from "./frame";
import OpenGallery from "./open";

export default async function Invitation() {
  const locale = (await getLocale()) as Locales;
  const studio = await publicStudio();
  return (
    <GalleryFrame locale={locale} studio={studio}>
      <OpenGallery sk={locale === "sk"} studio={!!studio?.name} />
    </GalleryFrame>
  );
}

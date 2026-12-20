import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import {
  Button,
  Container,
  Flex,
  Heading,
  Text,
  Badge,
  Card,
} from "@radix-ui/themes";
import {
  ArrowLeftIcon,
  StarIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import Image from "next/image";
import { eq } from "drizzle-orm";
import db from "@/db";
import { users } from "@/db/schema";
import { currentCart } from "@/db/cart";
import { labels } from "@/shop/labels";
import { Upload } from "@/shop/upload";
import { ownedGallery, requestSite, studioForOwner } from "@/studios/server";
import { clientLink } from "@/studios/address";
import { studioCopy } from "@/studios/copy";
import type { Locales } from "@/i18n/locales";
import { changeGallery } from "../../actions";
import Share from "./share";

export const metadata = {
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};
export default async function GalleryEditor({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const gallery = await ownedGallery((await params).id);
  if (!gallery) notFound();
  const [locale, studio, { origin }, partner] = await Promise.all([
    getLocale() as Promise<Locales>,
    studioForOwner(gallery.author),
    requestSite(),
    gallery.shared
      ? db()
          .select({ percent: users.galleryDiscount })
          .from(users)
          .where(eq(users.id, gallery.author))
          .get()
      : null,
    currentCart(),
  ]);
  const t = studioCopy[locale];
  const change = changeGallery.bind(null, gallery.id, gallery.revision);
  const link = clientLink(
    origin,
    locale,
    gallery.token,
    gallery.studioId ? studio?.slug : undefined,
  );
  return (
    <Container size="4" width="100%" my="6">
      <Flex direction="column" gap="5">
        <Button variant="ghost" color="gray" asChild className="self-start">
          <a href={"/" + locale + "/gallery"}>
            <ArrowLeftIcon className="size-4" />
            {labels[locale].gallery}
          </a>
        </Button>
        <Flex gap="3" wrap="wrap" align="center">
          <Heading size="8" className="break-words max-w-full">
            {gallery.title}
          </Heading>
          <Badge color={gallery.shared ? "green" : "gray"}>
            {gallery.shared ? t.live : t.draft}
          </Badge>
        </Flex>
        {gallery.shared ? (
          <Share
            key={link}
            locale={locale}
            link={link}
            action={change}
            message={[
              gallery.title,
              "",
              t.ready,
              ...(partner?.percent ? [t.printOffer(partner.percent)] : []),
            ].join("\n")}
          />
        ) : (
          <Card size="3">
            <form
              className="flex flex-wrap gap-3 justify-between items-center"
              action={change}
            >
              <Text color="gray" size="2">
                {t.private}
              </Text>
              <Button
                name="action"
                value="publish"
                disabled={!gallery.photos.length}
              >
                {t.publish}
              </Button>
            </form>
          </Card>
        )}
        <Upload gallery={gallery.id} locale={locale} />
        <div className="grid gap-4 grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5">
          {gallery.photos.map((photo) => {
            const cover =
              photo.id === (gallery.coverId ?? gallery.photos[0].id);
            return (
              <form key={photo.id} action={change} className="min-w-0">
                <input type="hidden" name="photo" value={photo.id} />
                <div className="relative overflow-hidden rounded-3 bg-gray-3">
                  <Image
                    unoptimized
                    src={"/api/photos/" + photo.id + "?manage=" + gallery.id}
                    alt={photo.name}
                    width={256}
                    height={256}
                    className="aspect-square object-cover w-full"
                  />
                  <Button
                    size="1"
                    color="gray"
                    highContrast
                    name="action"
                    value="remove"
                    aria-label={t.remove + " " + photo.name}
                    className="absolute top-2 right-2"
                  >
                    <XMarkIcon className="size-4" />
                  </Button>
                </div>
                <Text size="2" as="p" mt="2" truncate>
                  {photo.name}
                </Text>
                {cover ? (
                  <Badge mt="1">
                    <StarIcon className="size-3" />
                    {t.cover}
                  </Badge>
                ) : (
                  <Button
                    mt="1"
                    size="1"
                    color="gray"
                    variant="ghost"
                    name="action"
                    value="cover"
                  >
                    <StarIcon className="size-3" />
                    {t.setCover}
                  </Button>
                )}
              </form>
            );
          })}
        </div>
      </Flex>
    </Container>
  );
}

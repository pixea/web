import { Button, Container, Heading, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import Image from "next/image";
import { and, eq, sql } from "drizzle-orm";
import { getPathname, Link } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import getDb from "@/db";
import { galleryPhotos } from "@/db/schema";
import { capacity } from "@/studios/delivery";
import { invitation, managedGallery, site } from "@/studios/server";
import { manage } from "../../actions";
import CopyLink from "./copy";
import Upload from "./upload";

export default async function Manager({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const current = await managedGallery(id);
  if (!current) notFound();
  const { gallery } = current;
  const key = invitation(gallery);
  const locale = (await getLocale()) as Locales;
  const sk = locale === "sk";
  const rows = await getDb()
    .select()
    .from(galleryPhotos)
    .where(
      and(
        eq(galleryPhotos.galleryId, id),
        sql`(ready=1 or julianday(created)>julianday('now','-1 hour'))`,
      ),
    )
    .orderBy(galleryPhotos.created, galleryPhotos.id);
  const photos = rows.filter((row) => row.ready);
  const pending = rows.filter((row) => !row.ready);
  const change = manage.bind(null, id, gallery.revision);
  return (
    <Container size="3" className="w-full mt-5">
      <Link
        href="/gallery/manage"
        className="text-sm text-blue-11 hover:underline"
      >
        ← {sk ? "Moje galérie" : "My galleries"}
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Heading size="7" className="break-all">
          {gallery.title}
        </Heading>
        <span className="text-sm text-gray-11">
          {key ? (sk ? "Zdieľaná" : "Shared") : sk ? "Súkromná" : "Private"} ·{" "}
          {photos.length} / {capacity}
        </span>
      </div>
      {!key && (
        <details className="mt-2">
          <summary className="cursor-pointer text-sm text-blue-11">
            {sk ? "Premenovať" : "Rename"}
          </summary>
          <form className="mt-2 flex gap-2" action={change}>
            <TextField.Root
              name="title"
              aria-label={sk ? "Názov" : "Title"}
              defaultValue={gallery.title}
              maxLength={100}
              required
            />
            <Button type="submit" name="operation" value="rename">
              {sk ? "Uložiť" : "Save"}
            </Button>
          </form>
        </details>
      )}
      <section className="my-5 border-y border-gray-6 py-5">
        {key ? (
          <>
            <CopyLink
              sk={sk}
              link={
                (await site()).protocol +
                gallery.host +
                getPathname({ locale, href: "/gallery" }) +
                "#" +
                id +
                "." +
                key
              }
            />
            <form
              action={change}
              className="mt-4 flex flex-wrap items-center gap-3"
            >
              <Button
                type="submit"
                variant="soft"
                color="red"
                name="operation"
                value="stop"
              >
                {sk ? "Ukončiť zdieľanie" : "Stop sharing"}
              </Button>
              <span className="text-sm text-gray-11">
                {sk
                  ? "Odkaz prestane fungovať. Stiahnuté súbory zostanú klientom."
                  : "The link will stop working. Clients keep files already downloaded."}
              </span>
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-wrap justify-between items-start gap-4">
              <Upload id={id} remaining={capacity - rows.length} sk={sk} />
              {!!photos.length && !pending.length && (
                <form action={change}>
                  <Button size="3" name="operation" value="share" type="submit">
                    {sk ? "Vytvoriť odkaz" : "Create private link"}
                  </Button>
                </form>
              )}
            </div>
            {!!pending.length && (
              <div className="mt-4">
                <p>{sk ? "Nedokončené nahrávania" : "Unfinished uploads"}</p>
                {pending.map((photo) => (
                  <form
                    action={change}
                    key={photo.id}
                    className="mt-2 flex items-center gap-3"
                  >
                    <input type="hidden" name="photo" value={photo.id} />
                    <span className="break-all text-sm">{photo.name}</span>
                    <Button
                      size="1"
                      variant="soft"
                      name="operation"
                      value="remove"
                      color="red"
                    >
                      {sk ? "Zrušiť" : "Cancel"}
                    </Button>
                  </form>
                ))}
              </div>
            )}
          </>
        )}
      </section>
      <ul className="grid gap-x-4 gap-y-7 sm:grid-cols-2 md:grid-cols-3">
        {photos.map((photo, i) => {
          const cover = photo.id === (gallery.coverId ?? photos[0]?.id);
          return (
            <li key={photo.id}>
              <Image
                unoptimized
                width={640}
                height={480}
                src={`/api/gallery/${id}?owner=1&preview=1&photo=${photo.id}&v=${gallery.revision}`}
                alt={photo.name}
                className="aspect-[4/3] w-full rounded-2 bg-gray-3 object-contain"
              />
              <p className="mt-2 truncate text-sm">
                {i + 1}. {photo.name}
              </p>
              {!key && (
                <form
                  action={change}
                  className="mt-2 flex justify-between items-center gap-2"
                >
                  <input type="hidden" name="photo" value={photo.id} />
                  {cover ? (
                    <span className="text-sm font-medium">
                      {sk ? "Titulná fotka" : "Cover"}
                    </span>
                  ) : (
                    <Button
                      variant="soft"
                      type="submit"
                      name="operation"
                      value="cover"
                    >
                      {sk ? "Použiť ako titulnú" : "Set cover"}
                    </Button>
                  )}
                  <Button
                    variant="ghost"
                    type="submit"
                    name="operation"
                    value="remove"
                    color="red"
                  >
                    {sk ? "Odobrať" : "Remove"}
                  </Button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </Container>
  );
}

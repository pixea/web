import { FieldLabel } from "@/components/field-label";
import { Button, Container, Heading, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import Image from "next/image";
import { and, eq, sql } from "drizzle-orm";
import { Link } from "@/i18n/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import getDb from "@/db";
import { galleryPhotos } from "@/db/schema";
import { capacity } from "@/studios/delivery";
import { invitation, managedGallery, site } from "@/studios/server";
import { manage } from "../../actions";
import { deadlineLabel } from "@/studios/deadline";
import Confirm from "./confirm";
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
  const deadline = deadlineLabel(gallery.expiresAt, locale);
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
    <Container className="w-full mt-5">
      <Link
        href="/gallery/manage"
        className="text-sm text-blue-11 hover:underline"
      >
        ← {sk ? "Moje galérie" : "My galleries"}
      </Link>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
        <Heading as="h1" size="7">
          {gallery.title}
        </Heading>
        <span className="text-sm text-gray-11">
          {key ? (sk ? "Zdieľaná" : "Shared") : sk ? "Súkromná" : "Private"} ·{" "}
          {photos.length} / {capacity}
        </span>
      </div>
      {gallery.expiresAt ? (
        <form
          action={change}
          className="flex flex-wrap items-center gap-x-6 gap-y-2 mt-3 text-sm"
        >
          <time
            className="text-gray-11"
            dateTime={new Date(gallery.expiresAt).toISOString()}
          >
            {deadline}
          </time>
          <input type="hidden" name="deadline" value={gallery.expiresAt} />
          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-2">
              <FieldLabel required>{sk ? "Pridať dni" : "Add days"}</FieldLabel>
              <TextField.Root
                className="w-20"
                name="extra"
                type="number"
                min="1"
                max="365"
                defaultValue="30"
                required
              />
            </label>
            <Button name="operation" value="extend" variant="soft">
              {sk ? "Predĺžiť" : "Extend"}
            </Button>
          </div>
        </form>
      ) : (
        <p className="mt-2 text-sm text-gray-11">
          {sk ? "Počet dní od prvého zdieľania" : "Days from first share"} ·{" "}
          {gallery.retentionDays}
        </p>
      )}
      {!key && (
        <details className="mt-2">
          <summary className="cursor-pointer py-1 text-sm text-blue-11">
            {sk ? "Premenovať" : "Rename"}
          </summary>
          <form className="mt-2 flex items-end gap-2" action={change}>
            <label className="grid gap-1 text-sm font-medium">
              <FieldLabel required>{sk ? "Názov" : "Title"}</FieldLabel>
              <TextField.Root
                name="title"
                aria-label={sk ? "Názov" : "Title"}
                defaultValue={gallery.title}
                maxLength={100}
                required
              />
            </label>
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
              deadline={deadline}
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
            <form action={change} id="stop-sharing" className="mt-4">
              <Confirm sk={sk} form="stop-sharing" />
            </form>
          </>
        ) : (
          <>
            <div className="flex flex-wrap justify-between items-start gap-4">
              <Upload
                id={id}
                remaining={capacity - rows.length}
                pending={pending.map((photo) => photo.id)}
                sk={sk}
              />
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
            <li key={photo.id} className="min-w-0">
              <Image
                unoptimized
                width={640}
                height={480}
                src={`/api/gallery/${id}?owner=1&preview=1&photo=${photo.id}&v=${gallery.revision}`}
                alt={photo.name}
                className={`aspect-[4/3] w-full rounded-2 bg-gray-2 object-contain ${cover ? "ring-2 ring-blue-9 ring-offset-2 ring-offset-gray-1" : ""}`}
              />
              <p className="mt-2 truncate text-sm">
                {i + 1}. {photo.name}
              </p>
              {!key && (
                <form
                  action={change}
                  id={"edit-" + photo.id}
                  className="mt-2 flex flex-wrap justify-between items-center gap-2"
                >
                  <input type="hidden" name="photo" value={photo.id} />
                  {cover ? (
                    <span className="text-sm font-medium text-blue-11">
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
                  <Confirm
                    sk={sk}
                    form={"edit-" + photo.id}
                    photo={photo.name}
                  />
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </Container>
  );
}

import { Container, Heading, Button, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { desc, eq } from "drizzle-orm";
import getDb from "@/db";
import { galleries } from "@/db/schema";
import { Link } from "@/i18n/navigation";
import Studio from "./studio";
import { site, photographer } from "@/studios/server";
import { createGallery } from "../actions";

export default async function GalleriesPage() {
  const owner = await photographer();
  if (!owner) notFound();
  const sk = (await getLocale()) === "sk";
  const list = await getDb()
    .select()
    .from(galleries)
    .where(eq(galleries.photographerId, owner.userId))
    .orderBy(desc(galleries.created));
  return (
    <Container size="2" className="w-full mt-6">
      <Heading as="h1" size="7">
        {sk ? "Moje galérie" : "My galleries"}
      </Heading>
      <form
        className="mt-6 flex flex-wrap items-end gap-3"
        action={createGallery}
      >
        <label className="grid min-w-0 grow gap-2 font-medium">
          {sk ? "Názov novej galérie" : "New gallery name"}
          <TextField.Root
            size="3"
            name="title"
            autoComplete="off"
            maxLength={100}
            pattern=".*\S.*"
            required
          />
        </label>
        <label className="grid gap-2">
          {sk ? "Dni od zverejnenia" : "Days from publication"}
          <TextField.Root
            type="number"
            min="1"
            max="365"
            name="days"
            defaultValue="90"
            required
          />
        </label>
        <Button size="3" type="submit">
          {sk ? "Vytvoriť" : "Create gallery"}
        </Button>
      </form>
      <ul className="mt-6 divide-y divide-gray-6">
        {list.map((gallery) => (
          <li key={gallery.id}>
            <Link
              prefetch={false}
              href={{
                pathname: "/gallery/manage/[id]",
                params: { id: gallery.id },
              }}
              className="flex items-center justify-between gap-4 py-4"
            >
              <span className="font-medium text-blue-11 min-w-0 break-words hover:underline">
                {gallery.title}
              </span>
              <span className="shrink-0 text-sm text-gray-11">
                {gallery.expiresAt && gallery.expiresAt <= new Date().getTime()
                  ? sk
                    ? "Platnosť skončila"
                    : "Expired"
                  : gallery.share
                    ? sk
                      ? "Zdieľaná"
                      : "Shared"
                    : sk
                      ? "Súkromná"
                      : "Private"}{" "}
                →
              </span>
            </Link>
          </li>
        ))}
      </ul>
      <Studio
        sk={sk}
        root={(await site()).root}
        slug={owner.slug}
        name={owner.name}
        accent={owner.accent}
        logo={!!owner.logo}
      />
    </Container>
  );
}

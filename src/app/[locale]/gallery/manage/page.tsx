import { FieldLabel } from "@/components/field-label";
import { Container, Heading, Button, TextField } from "@radix-ui/themes";
import { getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import getDb from "@/db";
import { listGalleries } from "@/studios/gallery-list";
import { Link } from "@/i18n/navigation";
import Expiration from "./expiration";
import Studio from "./studio";
import { site, studioUser } from "@/studios/server";
import { createGallery } from "../actions";
import { deadlineLabel } from "@/studios/deadline";

export default async function GalleriesPage() {
  const result = await listGalleries(getDb(), await studioUser());
  if (!result) notFound();
  const { owner, galleries: list } = result;
  const locale = await getLocale();
  const sk = locale === "sk";
  return (
    <Container className="w-full mt-6">
      <Heading as="h1" size="7">
        {sk ? "Moje galérie" : "My galleries"}
      </Heading>
      <form
        className="mt-6 grid gap-5 rounded-xl border border-gray-6 p-5"
        action={createGallery}
      >
        <label className="grid min-w-0 grow gap-2 font-medium">
          <FieldLabel required>
            {sk ? "Názov novej galérie" : "New gallery name"}
          </FieldLabel>
          <TextField.Root
            size="3"
            name="title"
            autoComplete="off"
            maxLength={100}
            pattern=".*\S.*"
            required
          />
        </label>
        <Expiration sk={sk} />
        <Button className="justify-self-start" size="3" type="submit">
          {sk ? "Vytvoriť" : "Create gallery"}
        </Button>
      </form>
      <ul className="mt-6 divide-y divide-gray-6">
        {list.map((gallery) =>
          gallery.status === "expired" ? (
            <li
              key={gallery.id}
              className="flex items-center justify-between gap-4 py-4 text-gray-11"
            >
              <span className="min-w-0 break-words">{gallery.title}</span>
              <span className="shrink-0 text-sm">
                {sk ? "Platnosť skončila" : "Expired"}
              </span>
            </li>
          ) : (
            <li key={gallery.id}>
              <Link
                prefetch={false}
                href={{
                  pathname: "/gallery/manage/[id]",
                  params: { id: gallery.id },
                }}
                className="flex items-center justify-between gap-4 py-4"
              >
                <span className="min-w-0 break-words">
                  <span className="font-medium text-blue-11 hover:underline">
                    {gallery.title}
                  </span>
                  {gallery.expiresAt && (
                    <span className="block text-sm text-gray-11">
                      {deadlineLabel(gallery.expiresAt, locale)}
                    </span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-gray-11">
                  {gallery.status === "shared"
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
          ),
        )}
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

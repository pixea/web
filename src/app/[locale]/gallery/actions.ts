"use server";
import { randomBytes } from "node:crypto";
import { getLocale } from "next-intl/server";
import { redirect, notFound } from "next/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { refresh } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import db from "@/db";
import { galleries, studios } from "@/db/schema";
import { inspectUpload } from "@/shop/attach";
import { brandSchema, studioSlug } from "@/studios/address";
import {
  ownedGallery,
  photographer,
  sharedGallery,
  studioForOwner,
} from "@/studios/server";
import { addLine, catalog, customer } from "@/shop/bag";

function newToken() {
  return randomBytes(32).toString("base64url");
}

export async function saveBrand(_state: string, data: FormData) {
  const owner = await photographer();
  const current = await studioForOwner(owner);
  const slug = studioSlug.safeParse(current?.slug ?? data.get("slug"));
  if (!slug.success) return "invalid";
  const brand = brandSchema.safeParse({
    name: data.get("name"),
    accent: data.get("accent"),
    logo: data.get("logo") || null,
  });
  if (!brand.success) return "brandError";
  const result = current
    ? await db()
        .update(studios)
        .set(brand.data)
        .where(eq(studios.owner, owner))
        .run()
    : await db()
        .insert(studios)
        .values({ ...brand.data, owner, slug: slug.data })
        .onConflictDoNothing()
        .run();
  if (!result.meta.changes) return "taken";
  refresh();
  return "saved";
}

export async function createGallery(data: FormData) {
  const author = await photographer();
  const title = z.string().trim().min(1).max(120).parse(data.get("title"));
  const studio = await studioForOwner(author);
  const id = crypto.randomUUID();
  await db().insert(galleries).values({
    id,
    author,
    studioId: studio?.id,
    title,
    token: newToken(),
    shared: false,
  });
  redirect("/" + (await getLocale()) + "/gallery/manage/" + id);
}

export async function changeGallery(
  id: string,
  revision: number,
  data: FormData,
) {
  const current = await ownedGallery(id);
  if (!current || current.revision !== revision) {
    refresh();
    return;
  }
  const action = data.get("action");
  const photo = data.get("photo");
  let values: Partial<typeof galleries.$inferInsert>;
  if (action === "publish" && current.photos.length) values = { shared: true };
  else if (action === "stop") values = { shared: false, token: newToken() };
  else if (
    action === "cover" &&
    typeof photo === "string" &&
    current.photos.some((p) => p.id === photo)
  )
    values = { coverId: photo };
  else if (action === "remove" && current.photos.some((p) => p.id === photo)) {
    const photos = current.photos.filter((p) => p.id !== photo);
    values = {
      photos,
      coverId: current.coverId === photo ? null : current.coverId,
      ...(!photos.length ? { shared: false, token: newToken() } : {}),
    };
  } else return;
  await db()
    .update(galleries)
    .set({ ...values, revision: current.revision + 1 })
    .where(
      and(
        eq(galleries.id, id),
        eq(galleries.author, current.author),
        eq(galleries.revision, revision),
      ),
    );
  refresh();
}

export async function addGalleryPhoto(id: string, input: unknown) {
  const gallery = await ownedGallery(id);
  if (!gallery || gallery.photos.length >= 500)
    throw new Error("Gallery unavailable");
  const { file } = await inspectUpload(input, true);
  if (gallery.photos.some((p) => p.id === file.id)) return;
  const result = await db()
    .update(galleries)
    .set({ photos: [...gallery.photos, file], revision: gallery.revision + 1 })
    .where(
      and(
        eq(galleries.id, id),
        eq(galleries.author, gallery.author),
        eq(galleries.revision, gallery.revision),
      ),
    )
    .run();
  if (!result.meta.changes) throw new Error("Refresh gallery");
}

export async function printSelection(
  token: string,
  revision: number,
  data: FormData,
) {
  const entry = await sharedGallery(token);
  if (!entry) notFound();
  const { gallery } = entry;
  const selected = new Set(data.getAll("photo"));
  const photos = gallery.photos.filter((p) => selected.has(p.id));
  const product = (await catalog()).find((p) => p.id === data.get("product"));
  if (
    !product ||
    gallery.revision !== revision ||
    !photos.length ||
    photos.length !== selected.size
  ) {
    return false as const;
  }
  await customer(true);
  const id = await addLine(product.id, photos, {
    galleryId: gallery.id,
    studioId: gallery.studioId,
  });
  const locale = (await getLocale()) as Locales;
  redirect(
    getPathname({
      locale,
      href: { pathname: "/order/item/[id]", params: { id } },
    }),
  );
}

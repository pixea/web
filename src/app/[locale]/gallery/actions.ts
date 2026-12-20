"use server";
import { auth } from "@/auth";
import db from "@/db";
import { galleries } from "@/db/schema";
import { and, eq } from "drizzle-orm";
import { inspectUpload } from "@/shop/attach";

export async function addGalleryPhoto(id: string, input: unknown) {
  const user = (await auth())?.user;
  if (!user?.id || (!user.photographer && user.role !== "admin"))
    throw new Error("Forbidden");
  const where = and(eq(galleries.id, id), eq(galleries.author, user.id));
  const gallery = await db().query.galleries.findFirst({ where });
  if (!gallery || gallery.photos.length >= 500)
    throw new Error("Gallery unavailable");
  const { file } = await inspectUpload(input);
  if (gallery.photos.some((p) => p.id === file.id)) return;
  const result = await db()
    .update(galleries)
    .set({ photos: [...gallery.photos, file], revision: gallery.revision + 1 })
    .where(and(where, eq(galleries.revision, gallery.revision)))
    .run();
  if (result.meta.changes !== 1) throw new Error("Refresh gallery");
}

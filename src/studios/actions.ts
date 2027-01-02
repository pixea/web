"use server";

import { studioAccess } from "../db/permissions.ts";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import getDb from "@/db";
import { galleries } from "@/db/schema";
import {
  managedGallery,
  passwordDigest,
  photographer,
  site,
} from "@/studios/server";
import { capacity, maxBytes } from "@/studios/delivery";

const title = z.string().trim().min(1).max(100);
const clientName = z.string().trim().max(100);

export async function createGallery(form: FormData) {
  const owner = await photographer();
  const name = title.safeParse(form.get("title"));
  const client = clientName.safeParse(form.get("client") ?? "");
  const retentionDays = Number(form.get("days") ?? 90);
  if (
    !owner ||
    !name.success ||
    !client.success ||
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 365
  )
    return;
  const id = crypto.randomUUID();
  const inserted = await getDb()
    .$client.prepare(
      `INSERT INTO gallery (id, photographerId, title, client, retentionDays, ownerLocale)
     SELECT ?,p.userId,?,?,?,? FROM photographer p WHERE p.userId=? AND ${studioAccess}`,
    )
    .bind(
      id,
      name.data,
      client.data || null,
      retentionDays,
      await getLocale(),
      owner.userId,
    )
    .run();
  if (inserted.meta.changes === 1) return id;
}

export async function manage(id: string, revision: number, form: FormData) {
  const current = await managedGallery(id);
  if (!current || current.gallery.revision !== revision) return;
  const { gallery, owner } = current;
  const operation = form.get("operation");
  const update: Partial<typeof galleries.$inferInsert> = {
    revision: revision + 1,
  };
  const db = getDb();
  const match = and(
    eq(galleries.id, id),
    eq(galleries.revision, revision),
    eq(galleries.photographerId, owner.userId),
    sql`exists(select 1 from photographer p where p.userId=${owner.userId} and ${sql.raw(studioAccess)})`,
  );
  if (operation === "extend" && gallery.expiresAt) {
    const extra = Number(form.get("extra"));
    if (
      Number(form.get("deadline")) !== gallery.expiresAt ||
      !Number.isInteger(extra) ||
      extra < 1 ||
      extra > 365
    )
      return;
    // Extending the same delivery keeps open downloads and favourites valid.
    const saved = await db
      .update(galleries)
      .set({ expiresAt: gallery.expiresAt + extra * 86400000 })
      .where(and(match, eq(galleries.expiresAt, gallery.expiresAt)));
    return saved.meta.changes === 1;
  } else if (gallery.share) {
    if (operation !== "stop") return;
    update.share = null;
    update.host = null;
  } else if (operation === "share") {
    const { root, preview } = await site();
    update.host = owner.slug && !preview ? owner.slug + "." + root : root;
    update.expiresAt =
      gallery.expiresAt ?? Date.now() + gallery.retentionDays * 86400000;
    update.share = randomBytes(32).toString("base64url");
    update.opened = null;
    update.downloaded = null;
    const saved = await db
      .update(galleries)
      .set(update)
      .where(
        and(
          match,
          sql`exists(select 1 from galleryPhoto where galleryId=${id} and ready=1) and not exists(select 1 from galleryPhoto where galleryId=${id} and ready=0 and julianday(created)>julianday('now','-1 hour'))`,
        ),
      );
    return saved.meta.changes === 1;
  } else if (operation === "rename") {
    const next = title.safeParse(form.get("title"));
    if (!next.success) return;
    update.title = next.data;
  } else {
    const photo = String(form.get("photo"));
    if (operation === "remove") {
      const d1 = db.$client;
      const [, saved] = await d1.batch([
        d1
          .prepare(
            `DELETE FROM galleryPhoto WHERE id=? AND galleryId=? AND EXISTS (SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND revision=? AND share IS NULL AND ${studioAccess})`,
          )
          .bind(photo, id, id, revision),
        d1
          .prepare(
            "UPDATE gallery SET revision=revision+1,coverId=NULLIF(coverId,?) WHERE id=? AND changes()=1",
          )
          .bind(photo, id),
      ]);
      return saved.meta.changes === 1;
    }
    if (operation !== "cover") return;
    const valid = await db.$client
      .prepare(
        "SELECT id FROM galleryPhoto WHERE id=? AND galleryId=? AND ready=1",
      )
      .bind(photo, id)
      .first();
    if (!valid) return;
    update.coverId = photo;
  }
  const saved = await db.update(galleries).set(update).where(match);
  return saved.meta.changes === 1;
}

const section = z.string().trim().min(1).max(60);
const batch = z
  .array(
    z.object({
      name: z.string().min(1).max(256),
      size: z.int().min(1).max(maxBytes),
      section: section.optional(),
    }),
  )
  .min(1)
  .max(capacity);

export async function reservePhotos(id: string, input: unknown) {
  const files = batch.safeParse(input);
  const current = await managedGallery(id);
  if (!files.success || !current) return;
  const rows = files.data.map((file) => ({ ...file, id: crypto.randomUUID() }));
  const result = await getDb()
    .$client.prepare(
      `INSERT INTO galleryPhoto (id,galleryId,name,size,section,created)
    SELECT value->>'id',?,value->>'name',value->>'size',value->>'section',
      strftime('%Y-%m-%dT%H:%M:%fZ','now',printf('+%f seconds',key*0.001)) FROM json_each(?)
    WHERE EXISTS (SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND ${studioAccess})
    AND (SELECT count(*) FROM galleryPhoto WHERE galleryId=? AND (ready=1 OR julianday(created)>julianday('now','-1 hour'))) <= ?`,
    )
    .bind(id, JSON.stringify(rows), id, id, capacity - rows.length)
    .run();
  if (result.meta.changes === rows.length) return rows.map(({ id }) => id);
}

const details = z.object({
  client: clientName,
  allowDownload: z.boolean(),
  allowPrint: z.boolean(),
  agreed: z.int().min(1).max(capacity).nullable().optional(),
  note: z.string().trim().max(1000).optional(),
  watermark: z.boolean().optional(),
  clientEmail: z
    .union([z.literal(""), z.email().max(254).toLowerCase()])
    .optional(),
  remind: z.boolean().optional(),
  /** Empty takes the password away, undefined leaves it as it is. */
  password: z
    .union([z.literal(""), z.string().trim().min(4).max(60)])
    .optional(),
});

/** Who the gallery is for and what they may do. Open galleries keep working,
 *  and the change applies to them at once. */
export async function saveDetails(id: string, input: z.input<typeof details>) {
  const current = await managedGallery(id);
  const next = details.safeParse(input);
  if (!current || !next.success) return false;
  const { gallery, owner } = current;
  const {
    client,
    allowDownload,
    allowPrint,
    agreed = gallery.agreed,
    note = gallery.note,
    watermark = gallery.watermark,
    clientEmail = gallery.clientEmail,
    remind = gallery.remind,
    password,
  } = next.data;
  if (remind && !clientEmail) return false;
  const digest =
    password === undefined
      ? gallery.password
      : password && passwordDigest(id, password);
  const db = getDb().$client;
  const [saved] = await db.batch([
    db
      .prepare(
        `UPDATE gallery SET client=?,allowDownload=?,allowPrint=?,agreed=?,note=?,watermark=?,clientEmail=?,remind=?,password=?
        WHERE id=? AND photographerId=?
        AND EXISTS(SELECT 1 FROM photographer p WHERE p.userId=gallery.photographerId AND ${studioAccess})`,
      )
      .bind(
        client || null,
        Number(allowDownload),
        Number(allowPrint),
        agreed,
        note || null,
        Number(watermark),
        clientEmail || null,
        Number(remind),
        digest || null,
        id,
        owner.userId,
      ),
    // A new password also applies to clients who opened the gallery before.
    ...(digest && digest !== gallery.password
      ? [
          db
            .prepare(
              "DELETE FROM galleryRecipient WHERE galleryId=? AND changes()=1",
            )
            .bind(id),
        ]
      : []),
  ]);
  return saved.meta.changes === 1;
}

const some = z.array(z.uuid()).min(1).max(capacity);

/** Puts photos into a named part, or takes them out of one. */
export async function movePhotos(id: string, photos: string[], name: string) {
  const current = await managedGallery(id);
  const ids = some.safeParse(photos);
  const part = z.string().trim().max(60).safeParse(name);
  if (!current || !ids.success || !part.success) return false;
  const saved = await getDb()
    .$client.prepare(
      `UPDATE galleryPhoto SET section=? WHERE galleryId=? AND id IN (SELECT value FROM json_each(?))
      AND EXISTS(SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=galleryPhoto.galleryId AND ${studioAccess})`,
    )
    .bind(part.data || null, id, JSON.stringify(ids.data))
    .run();
  return saved.meta.changes > 0;
}

/** Takes several photos out at once. Only while nobody else sees them. */
export async function removePhotos(
  id: string,
  revision: number,
  photos: string[],
) {
  const current = await managedGallery(id);
  const ids = some.safeParse(photos);
  if (!current || !ids.success || current.gallery.revision !== revision)
    return false;
  const db = getDb().$client;
  const list = JSON.stringify(ids.data);
  const [, saved] = await db.batch([
    db
      .prepare(
        `DELETE FROM galleryPhoto WHERE galleryId=? AND id IN (SELECT value FROM json_each(?))
        AND EXISTS(SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND revision=? AND share IS NULL AND ${studioAccess})`,
      )
      .bind(id, list, id, revision),
    db
      .prepare(
        `UPDATE gallery SET revision=revision+1,coverId=iif(coverId IN (SELECT value FROM json_each(?)),NULL,coverId)
        WHERE id=? AND revision=? AND share IS NULL AND changes()>0`,
      )
      .bind(list, id, revision),
  ]);
  return saved.meta.changes === 1;
}

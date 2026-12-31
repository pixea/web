"use server";

import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { galleries } from "@/db/schema";
import { managedGallery, photographer, site } from "@/studios/server";
import { capacity, maxBytes } from "@/studios/delivery";

export async function setPhotographer(userId: string, enabled: boolean) {
  if ((await auth())?.user.role !== "admin" || typeof enabled !== "boolean")
    return;
  const db = getDb().$client;
  const grant = db
    .prepare(
      `INSERT INTO photographer (userId, enabled)
    SELECT id,? FROM user WHERE id=? AND emailVerified IS NOT NULL
    ON CONFLICT(userId) DO UPDATE SET enabled=excluded.enabled`,
    )
    .bind(Number(enabled), userId);
  const result = enabled
    ? await grant.run()
    : (
        await db.batch([
          grant,
          db
            .prepare(
              "UPDATE gallery SET share=NULL,host=NULL,revision=revision+1 WHERE photographerId=?",
            )
            .bind(userId),
        ])
      )[0];
  return result.meta.changes === 1;
}

const title = z.string().trim().min(1).max(100);

export async function createGallery(form: FormData) {
  const owner = await photographer();
  const name = title.safeParse(form.get("title"));
  const retentionDays = Number(form.get("days") ?? 90);
  if (
    !owner ||
    !name.success ||
    !Number.isInteger(retentionDays) ||
    retentionDays < 1 ||
    retentionDays > 365
  )
    return;
  const id = crypto.randomUUID();
  await getDb()
    .insert(galleries)
    .values({
      id,
      photographerId: owner.userId,
      title: name.data,
      retentionDays,
      ownerLocale: await getLocale(),
    });
  return id;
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
    const { root } = await site();
    // The persistent preview has one protected origin. No wildcard dev
    // subdomains or OAuth grants exist for individual studio slugs there.
    update.host =
      owner.slug && root !== "dev.pixea.sk" ? owner.slug + "." + root : root;
    update.expiresAt =
      gallery.expiresAt ?? Date.now() + gallery.retentionDays * 86400000;
    update.share = randomBytes(32).toString("base64url");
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
            "DELETE FROM galleryPhoto WHERE id=? AND galleryId=? AND EXISTS (SELECT 1 FROM gallery WHERE id=? AND revision=? AND share IS NULL)",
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

const batch = z
  .array(
    z.object({
      name: z.string().min(1).max(256),
      size: z.int().min(1).max(maxBytes),
    }),
  )
  .min(1)
  .max(capacity);

export async function reservePhotos(id: string, input: unknown) {
  const files = batch.safeParse(input);
  const current = await managedGallery(id);
  if (!files.success || !current || current.gallery.share) return;
  const rows = files.data.map((file) => ({ ...file, id: crypto.randomUUID() }));
  const result = await getDb()
    .$client.prepare(
      `INSERT INTO galleryPhoto (id,galleryId,name,size,created)
    SELECT value->>'id',?,value->>'name',value->>'size',
      strftime('%Y-%m-%dT%H:%M:%fZ','now',printf('+%f seconds',key*0.001)) FROM json_each(?)
    WHERE EXISTS (SELECT 1 FROM gallery WHERE id=? AND share IS NULL)
    AND (SELECT count(*) FROM galleryPhoto WHERE galleryId=? AND (ready=1 OR julianday(created)>julianday('now','-1 hour'))) <= ?`,
    )
    .bind(id, JSON.stringify(rows), id, id, capacity - rows.length)
    .run();
  if (result.meta.changes === rows.length) return rows.map(({ id }) => id);
}

"use server";

import { studioAccess } from "../db/permissions.ts";
import { randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { z } from "zod";
import getDb from "@/db";
import { galleries } from "@/db/schema";
import { managedGallery, photographer, site } from "@/studios/server";
import { capacity, maxBytes } from "@/studios/delivery";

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
  const inserted = await getDb()
    .$client.prepare(
      `INSERT INTO gallery (id, photographerId, title, retentionDays, ownerLocale)
     SELECT ?,p.userId,?,?,? FROM photographer p WHERE p.userId=? AND ${studioAccess}`,
    )
    .bind(id, name.data, retentionDays, await getLocale(), owner.userId)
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
  } else if (operation === "deliver") {
    if (
      !gallery.share ||
      gallery.delivery !== "selection" ||
      !gallery.selection?.length
    )
      return;
    const edits = await db.$client
      .prepare(
        "SELECT id,sourceId FROM galleryPhoto WHERE galleryId=? AND ready=1 AND sourceId IS NOT NULL",
      )
      .bind(id)
      .all<{ id: string; sourceId: string }>();
    const bySource = new Map(
      edits.results.map((row) => [row.sourceId, row.id]),
    );
    if (
      edits.results.length !== gallery.selection.length ||
      !gallery.selection.every((source) => bySource.has(source))
    )
      return;
    update.delivery = "delivered";
    update.coverId = bySource.get(gallery.selection[0]);
  } else if (operation === "discardEdit") {
    if (!gallery.share || gallery.delivery !== "selection") return;
    const d1 = db.$client;
    const [, changed] = await d1.batch([
      d1
        .prepare(
          `DELETE FROM galleryPhoto WHERE id=? AND galleryId=? AND sourceId IS NOT NULL AND EXISTS (SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND revision=? AND delivery='selection' AND ${studioAccess})`,
        )
        .bind(String(form.get("photo")), id, id, revision),
      d1
        .prepare(
          "UPDATE gallery SET revision=revision+1 WHERE id=? AND changes()=1",
        )
        .bind(id),
    ]);
    return changed.meta.changes === 1;
  } else if (gallery.share) {
    if (operation !== "stop") return;
    update.share = null;
    update.host = null;
  } else if (operation === "share") {
    if (!gallery.expiresAt) {
      const mode = z
        .enum(["free", "selection"])
        .safeParse(form.get("delivery") ?? "free");
      if (!mode.success) return;
      update.delivery = mode.data;
    }
    const { root, preview } = await site();
    update.host = owner.slug && !preview ? owner.slug + "." + root : root;
    update.expiresAt =
      gallery.expiresAt ?? Date.now() + gallery.retentionDays * 86400000;
    update.share = randomBytes(32).toString("base64url");
    const saved = await db
      .update(galleries)
      .set(update)
      .where(
        and(
          match,
          sql`exists(select 1 from galleryPhoto where galleryId=${id} and ready=1) and not exists(select 1 from galleryPhoto where galleryId=${id} and sourceId is null and ready=0 and julianday(created)>julianday('now','-1 hour'))`,
        ),
      );
    return saved.meta.changes === 1;
  } else if (operation === "rename") {
    const next = title.safeParse(form.get("title"));
    if (!next.success) return;
    update.title = next.data;
  } else {
    if (gallery.selection) return;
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

const batch = z
  .array(
    z.object({
      name: z.string().min(1).max(256),
      size: z.int().min(1).max(maxBytes),
    }),
  )
  .min(1)
  .max(capacity);

export async function reservePhotos(
  id: string,
  input: unknown,
  sourceId?: string,
) {
  const files = batch.safeParse(input);
  const current = await managedGallery(id);
  if (!files.success || !current) return;
  if (sourceId !== undefined) {
    if (
      files.data.length !== 1 ||
      !current.gallery.share ||
      current.gallery.delivery !== "selection" ||
      !current.gallery.selection?.includes(sourceId)
    )
      return;
    const next = crypto.randomUUID();
    const file = files.data[0];
    const result = await getDb()
      .$client.prepare(
        `INSERT INTO galleryPhoto (id,galleryId,name,size,sourceId)
       SELECT ?,?,?,?,? FROM gallery g JOIN photographer p ON p.userId=g.photographerId
       WHERE g.id=? AND g.share=? AND g.delivery='selection' AND ${studioAccess}
       AND NOT EXISTS(SELECT 1 FROM galleryPhoto WHERE galleryId=g.id AND sourceId=? AND (ready=1 OR julianday(created)>julianday('now','-1 hour')))`,
      )
      .bind(
        next,
        id,
        file.name,
        file.size,
        sourceId,
        id,
        current.gallery.share,
        sourceId,
      )
      .run();
    if (result.meta.changes === 1) return [next];
    return;
  }
  if (current.gallery.share || current.gallery.selection) return;
  const rows = files.data.map((file) => ({ ...file, id: crypto.randomUUID() }));
  const result = await getDb()
    .$client.prepare(
      `INSERT INTO galleryPhoto (id,galleryId,name,size,created)
    SELECT value->>'id',?,value->>'name',value->>'size',
      strftime('%Y-%m-%dT%H:%M:%fZ','now',printf('+%f seconds',key*0.001)) FROM json_each(?)
    WHERE EXISTS (SELECT 1 FROM gallery JOIN photographer p ON p.userId=gallery.photographerId WHERE gallery.id=? AND share IS NULL AND selection IS NULL AND ${studioAccess})
    AND (SELECT count(*) FROM galleryPhoto WHERE galleryId=? AND (ready=1 OR julianday(created)>julianday('now','-1 hour'))) <= ?`,
    )
    .bind(id, JSON.stringify(rows), id, id, capacity - rows.length)
    .run();
  if (result.meta.changes === rows.length) return rows.map(({ id }) => id);
}

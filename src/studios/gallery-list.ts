import { activeStudio } from "../db/roles.ts";
import { can, type AccountRole } from "../lib/acl.ts";
import { and, desc, eq, isNotNull, sql } from "drizzle-orm";
import type getDb from "@/db";
import { galleries, photographers } from "../db/schema.ts";

type Viewer =
  | { id?: string; verified: boolean; roles?: AccountRole[] }
  | undefined;
type Database = ReturnType<typeof getDb>;

export async function photographerProfile(db: Database, user: Viewer) {
  if (!user?.id || !can(user, "manageGalleries")) return;
  return db.query.photographers.findFirst({
    where: and(eq(photographers.userId, user.id), activeStudio),
  });
}

const pageSize = 40;

export async function listGalleries(db: Database, user: Viewer, page?: number) {
  const owner = await photographerProfile(db, user);
  if (!owner) return;

  // Return sharing state only. The invitation secret never leaves D1.
  const query = db
    .select({
      id: galleries.id,
      title: galleries.title,
      delivery: galleries.delivery,
      submitted: isNotNull(galleries.selection),
      cover:
        page === undefined
          ? sql<
              string | null
            >`coalesce(${galleries.coverId}, (select id from galleryPhoto where galleryId=gallery.id and ready=1 order by created, id limit 1))`
          : galleries.coverId,
      revision: galleries.revision,
      shared: isNotNull(galleries.share),
      expiresAt: galleries.expiresAt,
    })
    .from(galleries)
    .where(eq(galleries.photographerId, owner.userId))
    .orderBy(desc(galleries.created), desc(galleries.id));
  const rows =
    page === undefined
      ? await query
      : await query.limit(pageSize + 1).offset((page - 1) * pageSize);
  const now = Date.now();
  return {
    owner,
    galleries: (page === undefined ? rows : rows.slice(0, pageSize)).map(
      ({
        id,
        title,
        shared,
        expiresAt,
        cover,
        revision,
        delivery,
        submitted,
      }) => ({
        ...(page === undefined ? { cover, revision, delivery, submitted } : {}),
        id,
        title,
        expiresAt,
        status:
          expiresAt !== null && expiresAt <= now
            ? "expired"
            : shared
              ? "shared"
              : "private",
      }),
    ),
    nextPage: page !== undefined && rows.length > pageSize ? page + 1 : null,
  };
}

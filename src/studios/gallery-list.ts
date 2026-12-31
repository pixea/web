import { and, desc, eq, isNotNull } from "drizzle-orm";
import type getDb from "@/db";
import { galleries, photographers } from "../db/schema.ts";

type Viewer = { id?: string; verified: boolean } | undefined;
type Database = ReturnType<typeof getDb>;

export async function approvedPhotographer(db: Database, user: Viewer) {
  if (!user?.verified || !user.id) return;
  return db.query.photographers.findFirst({
    where: and(
      eq(photographers.userId, user.id),
      eq(photographers.enabled, true),
    ),
  });
}

const pageSize = 40;

export async function listGalleries(db: Database, user: Viewer, page?: number) {
  const owner = await approvedPhotographer(db, user);
  if (!owner) return;

  // Return sharing state only. The invitation secret never leaves D1.
  const query = db
    .select({
      id: galleries.id,
      title: galleries.title,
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
      ({ id, title, shared, expiresAt }) => ({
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

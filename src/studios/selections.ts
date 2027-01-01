import { z } from "zod";
import { capacity } from "./delivery.ts";

/** What a client sends with one press of the button. */
export const selectionInput = z.object({
  /** Made in the client's browser, so sending again replaces their own. */
  id: z.uuid(),
  name: z.string().trim().max(100),
  photos: z
    .array(
      z.object({
        id: z.string().min(1).max(64),
        note: z.string().trim().max(300).optional(),
      }),
    )
    .min(1)
    .max(capacity),
});
export type SelectionInput = z.input<typeof selectionInput>;

export type Selection = {
  id: string;
  name: string | null;
  sent: number;
  seen: number | null;
  photos: { id: string; note?: string }[];
};

const limit = 20;

/** Keeps a client's selection. Every photo has to be in the gallery. */
export async function saveSelection(
  db: D1Database,
  galleryId: string,
  input: unknown,
  now = Date.now(),
) {
  const parsed = selectionInput.safeParse(input);
  if (!parsed.success) return false;
  const { id, name, photos } = parsed.data;
  const ids = photos.map((photo) => photo.id);
  if (new Set(ids).size !== ids.length) return false;
  const saved = await db
    .prepare(
      `INSERT INTO gallerySelection(id,galleryId,name,photos,sent)
      SELECT ?1,?2,?3,?4,?5
      WHERE (SELECT count(*) FROM galleryPhoto WHERE galleryId=?2 AND ready=1 AND id IN (SELECT value FROM json_each(?6)))=?7
        AND ((SELECT count(*) FROM gallerySelection WHERE galleryId=?2)<${limit} OR EXISTS(SELECT 1 FROM gallerySelection WHERE id=?1 AND galleryId=?2))
      ON CONFLICT(id) DO UPDATE SET name=excluded.name,photos=excluded.photos,sent=excluded.sent,seen=NULL
      WHERE galleryId=excluded.galleryId`,
    )
    .bind(
      id,
      galleryId,
      name || null,
      JSON.stringify(
        photos.map((photo) =>
          photo.note ? { id: photo.id, note: photo.note } : { id: photo.id },
        ),
      ),
      now,
      JSON.stringify(ids),
      ids.length,
    )
    .run();
  return saved.meta.changes === 1;
}

/** The newest first. Photos that have left the gallery drop out. */
export async function readSelections(
  db: D1Database,
  galleryId: string,
  present: Set<string>,
): Promise<Selection[]> {
  const { results } = await db
    .prepare(
      "SELECT id,name,photos,sent,seen FROM gallerySelection WHERE galleryId=? ORDER BY sent DESC,id",
    )
    .bind(galleryId)
    .all<Omit<Selection, "photos"> & { photos: string }>();
  return results.map((row) => ({
    ...row,
    photos: (JSON.parse(row.photos) as Selection["photos"]).filter(({ id }) =>
      present.has(id),
    ),
  }));
}

export async function setSeen(
  db: D1Database,
  galleryId: string,
  id: string,
  seen: boolean,
  now = Date.now(),
) {
  const saved = await db
    .prepare("UPDATE gallerySelection SET seen=? WHERE id=? AND galleryId=?")
    .bind(seen ? now : null, id, galleryId)
    .run();
  return saved.meta.changes === 1;
}

export type GalleryCard = {
  id: string;
  title: string;
  client: string | null;
  created: string;
  revision: number;
  cover: string | null;
  shared: number;
  expiresAt: number | null;
  photos: number;
  opened: number | null;
  downloaded: number | null;
  /** The newest selection nobody has dealt with. */
  waiting: number | null;
  picked: number;
  sender: string | null;
};

/** Every gallery with what its client has done so far. */
export async function galleryCards(db: D1Database, owner: string) {
  return (
    await db
      .prepare(
        `SELECT g.id,g.title,g.client,g.created,g.revision,g.share IS NOT NULL shared,g.expiresAt,g.opened,g.downloaded,
          coalesce(g.coverId,(SELECT id FROM galleryPhoto WHERE galleryId=g.id AND ready=1 ORDER BY created,id LIMIT 1)) cover,
          (SELECT count(*) FROM galleryPhoto WHERE galleryId=g.id AND ready=1) photos,
          s.sent waiting,coalesce(json_array_length(s.photos),0) picked,s.name sender
        FROM gallery g LEFT JOIN gallerySelection s ON s.id=(
          SELECT id FROM gallerySelection WHERE galleryId=g.id AND seen IS NULL ORDER BY sent DESC,id LIMIT 1)
        WHERE g.photographerId=? ORDER BY g.created DESC,g.id DESC`,
      )
      .bind(owner)
      .all<GalleryCard>()
  ).results;
}

export type Step = "selection" | "upload" | "share" | "remind" | "open";
export const expired = (
  { expiresAt }: Pick<GalleryCard, "expiresAt">,
  now: number,
) => expiresAt !== null && expiresAt <= now;

/** The one thing to do next with a gallery. */
export function nextStep(card: GalleryCard): Step {
  if (card.waiting) return "selection";
  if (!card.photos) return "upload";
  if (!card.shared) return "share";
  return card.opened ? "open" : "remind";
}

/** Galleries put together by the client's name, the latest client first. */
export function byClient(cards: GalleryCard[], now: number) {
  const clients = new Map<string, { name: string; galleries: GalleryCard[] }>();
  for (const card of cards) {
    if (!card.client || expired(card, now)) continue;
    const key = card.client.toLocaleLowerCase("sk").replace(/\s+/g, " ");
    const entry = clients.get(key) ?? { name: card.client, galleries: [] };
    entry.galleries.push(card);
    clients.set(key, entry);
  }
  return [...clients.values()];
}

import type { Snapshot } from "@/shop/model";
import type { Status } from "@/shop/sequence";

export type StudioOrder = {
  id: string;
  reference: string;
  created: string;
  status: Status;
  cancelled: boolean;
  paid: boolean;
  total: number;
  /** Less than the usual price, thanks to the agreed prices. */
  saved: number;
  lines: Snapshot["lines"];
  galleries: string[];
  recipient: string | null;
  /** For the studio's own client, with no prices in the parcel. */
  direct: boolean;
  invoices: { id: string; number: string; issued: string }[];
};

/** The photographer's own orders, the newest first. With a gallery, only
 *  those printed from its photos. */
export async function studioOrders(
  db: D1Database,
  userId: string,
  galleryId?: string,
  limit = 100,
): Promise<StudioOrder[]> {
  const { results } = await db
    .prepare(
      `SELECT o.id,o.reference,o.created,o.status,o.cancelledAt,o.paid,o.total,o.snapshot,
        (SELECT json_group_array(json_object('id',i.id,'number',i.number,'issued',i.issueDate))
          FROM invoice i WHERE i.orderId=o.id) invoices
      FROM "order" o WHERE o.userId=?1 AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
        AND (?2 IS NULL OR instr(o.snapshot,'"gallery/'||?2||'/')>0)
      ORDER BY o.created DESC,o.id DESC LIMIT ?3`,
    )
    .bind(userId, galleryId ?? null, limit)
    .all<{
      id: string;
      reference: string;
      created: string;
      status: Status;
      cancelledAt: string | null;
      paid: number;
      total: number;
      snapshot: string;
      invoices: string;
    }>();
  return results.map((row) => {
    const { lines, reward, checkout } = JSON.parse(row.snapshot) as Snapshot;
    return {
      id: row.id,
      reference: row.reference,
      created: row.created,
      status: row.status,
      cancelled: row.cancelledAt !== null,
      paid: !!row.paid,
      total: row.total,
      saved: reward?.source === "customer" ? reward.cents : 0,
      lines,
      galleries: [
        ...new Set(
          lines.flatMap(({ item }) =>
            item.files.items.flatMap(({ metadata }) =>
              typeof metadata?.gallery === "string" ? metadata.gallery : [],
            ),
          ),
        ),
      ],
      recipient: checkout.recipient ?? null,
      direct: !!checkout.unpriced,
      invoices: JSON.parse(row.invoices),
    };
  });
}

import { can, type AccountRole } from "../lib/acl.ts";
import type { Order } from "@/db/schema";
import { stages, type Stage } from "./attention.ts";
import type { Payment } from "./model";

export const pageSize = 40;

export type QueueRow = Pick<
  Order,
  "id" | "status" | "cancelledAt" | "created"
> & {
  paid: number;
  total: number;
  reference: string;
  payment: Payment;
  correction: "waiting" | "submitted" | null;
};

const accepted =
  "snapshot IS NOT NULL AND reference IS NOT NULL AND total IS NOT NULL";

type StaffViewer = { roles?: AccountRole[]; verified: boolean } | undefined;

export function canListStaffOrders(user: StaffViewer) {
  return can(user, "backOffice");
}

export async function listStaffOrders(
  db: D1Database,
  user: StaffViewer,
  query: Parameters<typeof staffOrders>[1],
) {
  if (!canListStaffOrders(user)) return;
  const rows = await staffOrders(db, query);
  return {
    orders: rows.slice(0, pageSize),
    nextPage: rows.length > pageSize ? query.page + 1 : null,
  };
}

export async function staffOrders(
  db: D1Database,
  {
    page,
    history,
    stage,
    corrections,
  }: {
    page: number;
    history: boolean;
    stage?: Stage;
    corrections: boolean;
  },
) {
  const offset = (page - 1) * pageSize;
  const limit = pageSize + 1;
  const statuses = stage ? [stage] : stages;
  // Bound each orders_by_status index walk before merging the stages.
  const selection = history
    ? `SELECT id, created FROM "order"
       WHERE (status='delivered' OR cancelledAt IS NOT NULL) AND ${accepted}`
    : statuses
        .map(
          (_, priority) => `
       SELECT * FROM (
         SELECT id, created, ${priority} priority FROM "order"
         WHERE status=? AND cancelledAt IS NULL AND ${accepted}
         ORDER BY created, id LIMIT ?
       )`,
        )
        .join(" UNION ALL ");
  const sort = history ? "created DESC, id DESC" : "priority, created, id";
  const correction =
    corrections && !history
      ? `(SELECT CASE WHEN submittedAt IS NULL THEN 'waiting' ELSE 'submitted' END
       FROM orderCorrection WHERE orderId=o.id ORDER BY version DESC LIMIT 1)`
      : "NULL";
  const { results } = await db
    .prepare(
      `
    WITH page AS MATERIALIZED (${selection} ORDER BY ${sort} LIMIT ? OFFSET ?)
    SELECT id, created, o.reference, o.status, o.total, o.cancelledAt, o.paid,
           json_extract(o.snapshot,'$.checkout.payment') payment, ${correction} correction
    FROM page JOIN "order" o USING (id, created) ORDER BY ${sort}
  `,
    )
    .bind(
      ...(history
        ? []
        : statuses.flatMap((status) => [status, offset + limit])),
      limit,
      offset,
    )
    .all<QueueRow>();
  return results;
}

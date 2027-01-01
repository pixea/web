import { mcpMember } from "../db/permissions.ts";
import { assignedRoles, type AccountRole } from "../lib/acl.ts";

/* Who orders, how often and for how much. */

export const groups = ["all", "pro", "returning", "quiet", "team"] as const;
export type Group = (typeof groups)[number];

/** Nobody has heard from them for this long. */
export const quietDays = 180;
/** A transfer that has not come by now is late. */
export const lateDays = 7;
const day = 86_400_000;

export type Customer = {
  id: string;
  name: string | null;
  email: string | null;
  company: string | null;
  roles: AccountRole[];
  created: string;
  verified: boolean;
  mcpBeta: boolean;
  orders: number;
  paid: number;
  last: string | null;
};

export function inGroup(
  { roles, orders, last }: Pick<Customer, "roles" | "orders" | "last">,
  group: Group,
  now = Date.now(),
) {
  switch (group) {
    case "pro":
      return roles.includes("photographer");
    case "returning":
      return orders > 1;
    case "quiet":
      return !!last && now - Date.parse(last) > quietDays * day;
    case "team":
      return roles.includes("admin");
    default:
      return true;
  }
}

const accepted =
  "o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL AND o.cancelledAt IS NULL";
const income =
  "coalesce(sum(CASE WHEN o.paid=1 THEN coalesce(o.settledCents,o.total) END),0)";

export async function customerList(db: D1Database) {
  const { results } = await db
    .prepare(
      `SELECT user.id,user.name,user.email,user.company,user.roles,user.created,
        user.emailVerified IS NOT NULL verified,${mcpMember} mcpBeta,
        coalesce(s.orders,0) orders,coalesce(s.paid,0) paid,s.last
      FROM user LEFT JOIN (
        SELECT o.userId,count(*) orders,${income} paid,max(o.created) last
        FROM "order" o WHERE o.userId IS NOT NULL AND ${accepted} GROUP BY o.userId
      ) s ON s.userId=user.id
      ORDER BY coalesce(s.last,user.created) DESC,user.id`,
    )
    .all<
      Omit<Customer, "roles" | "verified" | "mcpBeta"> & {
        roles: string | null;
        verified: number;
        mcpBeta: number;
      }
    >();
  return results.map((row): Customer => ({
    ...row,
    roles: assignedRoles(row.roles ? JSON.parse(row.roles) : null),
    verified: !!row.verified,
    mcpBeta: !!row.mcpBeta,
  }));
}

/** Everything the customer page says about one account. */
export async function customerDetail(
  db: D1Database,
  id: string,
  now = Date.now(),
) {
  const own = `FROM "order" o WHERE o.userId=? AND ${accepted}`;
  // Cash on delivery is owed only once the parcel has arrived.
  const owed = `o.paid=0 AND (json_extract(o.snapshot,'$.checkout.payment')='transfer' OR o.status='delivered')`;
  const late = new Date(now - lateDays * day).toISOString();
  const [totals, favourite, studio] = await db.batch([
    db
      .prepare(
        `SELECT count(*) orders,${income} paid,coalesce(sum(o.paid),0) paidOrders,min(o.created) first,
          coalesce(sum(CASE WHEN ${owed} THEN o.total END),0) owed,
          coalesce(sum(CASE WHEN ${owed} AND o.created<? THEN o.total END),0) late ${own}`,
      )
      .bind(late, id),
    db
      .prepare(
        `SELECT json_extract(l.value,'$.name') name,count(DISTINCT o.id) n
        FROM "order" o JOIN json_each(o.snapshot,'$.lines') l
        WHERE o.userId=? AND ${accepted}
        GROUP BY json_extract(l.value,'$.item.productId') ORDER BY n DESC,max(o.created) DESC LIMIT 1`,
      )
      .bind(id),
    db
      .prepare(
        `SELECT p.slug,
          (SELECT count(*) FROM gallery g WHERE g.photographerId=p.userId) galleries,
          (SELECT count(*) FROM galleryPhoto f JOIN gallery g ON g.id=f.galleryId
            WHERE g.photographerId=p.userId AND f.ready=1) photos,
          (SELECT coalesce(sum(f.size),0) FROM galleryPhoto f JOIN gallery g ON g.id=f.galleryId
            WHERE g.photographerId=p.userId AND f.ready=1) bytes
        FROM photographer p WHERE p.userId=?`,
      )
      .bind(id),
  ]);
  const name = (favourite.results[0] as { name: string } | undefined)?.name;
  return {
    totals: totals.results[0] as {
      orders: number;
      paid: number;
      paidOrders: number;
      first: string | null;
      owed: number;
      late: number;
    },
    favourite: name
      ? (JSON.parse(name) as { sk: string; en: string })
      : undefined,
    studio: studio.results[0] as
      | {
          slug: string | null;
          galleries: number;
          photos: number;
          bytes: number;
        }
      | undefined,
  };
}

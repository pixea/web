import { and, eq, or, lte, isNotNull, sql } from "drizzle-orm";
import { enabled } from "@/shop/corrections/records";
import getDb from "@/db";
import { reason } from "../transfers/reason";
import { orders } from "@/db/schema";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import {
  businessCutoff,
  stageLimits,
  stages,
  type Stage,
  type AttentionItem,
  type Sources,
} from "@/shop/attention";

function href(locale: Locales, id: string) {
  return getPathname({
    locale,
    href: { pathname: "/orders/[id]", params: { id } },
  });
}

async function failedMail(
  locale: Locales,
  now: number,
): Promise<AttentionItem[]> {
  const { results } = await getDb()
    .$client.prepare(
      `
    SELECT q.orderId, o.reference, q.staff, min(q.tried) AS since
    FROM outbox q INDEXED BY mail_queue JOIN "order" o ON o.id=q.orderId
    WHERE (o.cancelledAt IS NULL OR q.id='cancelled-'||o.id) AND q.sent IS NULL AND q.tried IS NOT NULL AND (q.lease IS NULL OR q.tried<?)
      AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
    GROUP BY q.orderId,q.staff
  `,
    )
    .bind(new Date(now - 120000).toISOString())
    .all<{
      orderId: string;
      reference: string;
      staff: number;
      since: string;
    }>();
  return results.map(({ orderId, reference, staff, since }) => ({
    orderId,
    reference,
    since,
    href: href(locale, orderId) + "#messages",
    reason: staff ? "staffMail" : "customerMail",
  }));
}

async function stalled(
  locale: Locales,
  now: number,
  limits: Partial<Record<Stage, number>>,
): Promise<AttentionItem[]> {
  const active = Object.keys(limits) as Stage[];
  const entered = sql<string>`coalesce((
    select q.created from outbox q
    where q.orderId="order".id and q.staff=0 and q.status="order".status
    order by q.revision, q.rowid limit 1
  ), ${orders.updated})`;
  const rows = await getDb()
    .select({
      orderId: orders.id,
      reference: orders.reference,
      status: orders.status,
      since: sql<string>`case when ${orders.status}='new' then ${orders.created} else ${entered} end`,
    })
    .from(orders)
    .where(
      and(
        sql`${orders.cancelledAt} IS NULL`,
        or(
          ...active.map((stage) => {
            const cutoff = new Date(
              businessCutoff(now, limits[stage]!),
            ).toISOString();
            return and(
              eq(orders.status, stage),
              stage === "new"
                ? lte(orders.created, cutoff)
                : sql`${entered} <= ${cutoff}`,
            );
          }),
        ),
        isNotNull(orders.snapshot),
        isNotNull(orders.reference),
        isNotNull(orders.total),
      ),
    );
  return rows.flatMap(({ orderId, reference, since, status }) => {
    if (!reference) return [];
    return [
      {
        orderId,
        reference,
        since,
        href: href(locale, orderId),
        reason: "stage",
        detail: copy[locale].status[status],
      },
    ];
  });
}

async function bankReview(
  locale: Locales,
): Promise<AttentionItem[] | undefined> {
  const db = getDb().$client;
  if (
    !(await db
      .prepare(
        "SELECT lastSync FROM bankSync WHERE source NOT LIKE 'fio:%' AND source!='fio' OR source='fio:complete' LIMIT 1",
      )
      .first())
  )
    return;
  const { results } = await db
    .prepare(
      "SELECT id, booked, reference, reason, orderId FROM bankMovement WHERE reviewed IS NULL AND reason!='matched' ORDER BY booked",
    )
    .all<{
      id: string;
      booked: string;
      reference: string | null;
      reason: string;
      orderId: string | null;
    }>();
  return results.map((entry) => ({
    reason: "bank",
    since: entry.booked,
    reference: entry.reference || entry.id,
    orderId: entry.orderId ?? undefined,
    detail: reason(entry.reason, locale === "sk"),
    href: getPathname({
      locale,
      href: { pathname: "/orders/transfers", query: { id: entry.id } },
    }),
  }));
}

async function corrections(locale: Locales): Promise<AttentionItem[]> {
  const { results } = await getDb()
    .$client.prepare(
      `
    SELECT c.orderId,o.reference,c.requestedAt,c.submittedAt FROM "order" o
    JOIN orderCorrection c ON c.rowid=(
      SELECT rowid FROM orderCorrection WHERE orderId=o.id ORDER BY version DESC LIMIT 1
    )
    WHERE o.status IN (${stages.map(() => "?").join(",")}) AND o.cancelledAt IS NULL
      AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
  `,
    )
    .bind(...stages)
    .all<{
      orderId: string;
      reference: string;
      requestedAt: string;
      submittedAt: string | null;
    }>();
  return results.map((c) => ({
    orderId: c.orderId,
    reference: c.reference,
    reason: c.submittedAt ? "review" : "customer",
    since: c.submittedAt ?? c.requestedAt,
    href: href(locale, c.orderId) + "#corrections",
  }));
}

async function customerReplies(locale: Locales): Promise<AttentionItem[]> {
  const { results } = await getDb()
    .$client.prepare(
      `SELECT r.orderId, coalesce(o.reference, substr(r.id,8)) AS reference, min(r.created) AS since
    FROM orderReply r LEFT JOIN "order" o ON o.id=r.orderId
    WHERE r.reviewed IS NULL
    GROUP BY r.orderId, coalesce(o.reference, substr(r.id,8))`,
    )
    .all<{ orderId: string | null; reference: string; since: string }>();
  return results.map(({ orderId, reference, since }) => ({
    orderId: orderId ?? undefined,
    reference,
    since,
    reason: orderId ? "reply" : "inbound",
    href: orderId ? href(locale, orderId) + "#conversation" : "",
  }));
}

export async function checks(locale: Locales) {
  const now = Date.now();
  const setting = process.env.PIXEA_ATTENTION_HOURS;
  const limits = stageLimits(setting);
  const [mail, orders, bank, edits, replies] = await Promise.all([
    failedMail(locale, now).catch(() => undefined),
    limits ? stalled(locale, now, limits).catch(() => undefined) : undefined,
    bankReview(locale).catch(() => undefined),
    enabled() ? corrections(locale).catch(() => undefined) : undefined,
    customerReplies(locale).catch(() => undefined),
  ]);
  const sources: Sources = {
    mail,
    orders,
    bank,
    invoices: undefined,
    corrections: edits,
    replies,
  };
  return { now, sources, limits, configured: setting !== "" };
}

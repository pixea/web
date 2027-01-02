import { and, eq, or, lte, isNotNull, sql } from "drizzle-orm";
import { firstAttemptDelay, leaseMs } from "@/shop/outbox";
import { sendsMail } from "@/shop/mail";
import { undoMs } from "@/shop/sequence";
import { enabled } from "@/shop/corrections/records";
import getDb from "@/db";
import { reason } from "@/shop/transfer-reason";
import { orders } from "@/db/schema";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { copy } from "@/shop/copy";
import { enabled as issuesInvoices } from "@/shop/invoices/ledger";
import { deliveryFailures, issueFailures } from "@/shop/invoices/attention";
import { configured } from "@/shop/verteco/client";
import {
  businessCutoff,
  receiptHours,
  stages,
  type Stage,
  type AttentionItem,
  type Calendar,
  type Sources,
} from "@/shop/attention";
import { splitPostponed } from "@/shop/postpone";
import { activeLimits, readPreferences } from "@/shop/settings/preferences";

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
  // A test site never sends, so waiting there is not a problem to solve.
  if (process.env.PIXEA_ENVIRONMENT === "preview" && !sendsMail()) return [];
  const { results } = await getDb()
    .$client.prepare(
      `
    SELECT q.orderId, o.reference, q.staff, min(coalesce(q.tried,q.created,o.created)) AS since
    FROM outbox q JOIN "order" o ON o.id=q.orderId
    WHERE (o.cancelledAt IS NULL OR q.id='cancelled-'||o.id) AND q.sent IS NULL AND (q.lease IS NULL OR q.tried<?)
      AND (q.tried IS NOT NULL OR coalesce(q.created,o.created)<=?)
      AND NOT (q.id LIKE 'status-%' AND q.tried IS NULL AND q.created>?)
      AND o.snapshot IS NOT NULL AND o.reference IS NOT NULL AND o.total IS NOT NULL
    GROUP BY q.orderId,q.staff
  `,
    )
    .bind(
      new Date(now - leaseMs).toISOString(),
      new Date(now - firstAttemptDelay).toISOString(),
      new Date(now - undoMs - firstAttemptDelay).toISOString(),
    )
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
  calendar: Calendar,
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
              businessCutoff(now, limits[stage]!, calendar),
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
        "SELECT lastSync FROM bankSync WHERE source NOT IN ('fio:verified','fio:request','fio:status','fio') LIMIT 1",
      )
      .first())
  )
    return;
  const { results } = await db
    .prepare(
      "SELECT id, booked, reference, reason, orderId, cents, currency FROM bankMovement WHERE reviewed IS NULL AND reason!='matched' ORDER BY booked",
    )
    .all<{
      id: string;
      booked: string;
      cents: number;
      currency: string;
      reference: string | null;
      reason: string;
      orderId: string | null;
    }>();
  return results.map((entry) => ({
    reason: "bank",
    since: entry.booked,
    reference: entry.reference || entry.id,
    orderId: entry.orderId ?? undefined,
    detail:
      entry.reason === "unknown"
        ? new Intl.NumberFormat(locale, {
            style: "currency",
            currency: entry.currency,
          }).format(entry.cents / 100)
        : reason(entry.reason, locale === "sk"),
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

async function invoiceReview(
  locale: Locales,
): Promise<AttentionItem[] | undefined> {
  if (!issuesInvoices(process.env)) return;
  const rows = await issueFailures(getDb().$client);
  const sk = locale === "sk";
  const document = {
    advance: sk ? "Preddavok" : "Advance",
    supply: sk ? "Dodanie" : "Supply",
    correction: sk ? "Oprava" : "Correction",
  };
  const causes = {
    ledger: sk ? "Uloženie dokladu" : "Saving the document",
    provider: sk ? "Verteco je nedostupné" : "Verteco unavailable",
    validation: sk ? "Verteco odmietlo údaje" : "Verteco validation failed",
  };
  return rows.map(
    ({ orderId, reference, attemptedAt, kind, reason, number }) => ({
      reason: "invoice",
      orderId,
      reference,
      since: attemptedAt,
      detail: [document[kind], number, causes[reason]]
        .filter(Boolean)
        .join(" · "),
      href: href(locale, orderId) + "#documents",
    }),
  );
}

async function deliveryReview(
  locale: Locales,
  now: number,
  calendar: Calendar,
): Promise<AttentionItem[] | undefined> {
  const rows = await deliveryFailures(
    getDb().$client,
    now,
    businessCutoff(now, receiptHours, calendar),
  );
  if (!rows.length && !configured(process.env)) return;
  const sk = locale === "sk";
  const statuses = {
    ready: sk ? "Neodoslané" : "Not sent",
    unknown: sk ? "Odoslanie nepotvrdené" : "Submission unconfirmed",
    pending: sk ? "Doručenie nepotvrdené" : "Delivery unconfirmed",
    failed: sk ? "Nedoručené" : "Delivery failed",
    rejected: sk ? "Hlásenie zamietnuté" : "Report rejected",
    reserved: sk ? "Prijaté s výhradou" : "Accepted with reservations",
    delayed: sk ? "Čaká na potvrdenie C5" : "Awaiting C5 response",
  };
  return rows.map(
    ({ orderId, reference, reason, id, number, since, status }) => ({
      reason,
      orderId,
      reference,
      since,
      detail: number + " · " + statuses[status],
      href:
        href(locale, orderId) +
        (reason === "taxReport" ? "#report-" : "#invoice-") +
        id,
    }),
  );
}

export async function checks(locale: Locales) {
  const now = Date.now();
  const settings = await readPreferences(getDb().$client);
  const limits = activeLimits(settings);
  const calendar = settings.hours;
  const [mail, orders, bank, edits, replies, invoices, verteco] =
    await Promise.all([
      failedMail(locale, now).catch(() => undefined),
      limits
        ? stalled(locale, now, limits, calendar).catch(() => undefined)
        : undefined,
      bankReview(locale).catch(() => undefined),
      enabled() ? corrections(locale).catch(() => undefined) : undefined,
      customerReplies(locale).catch(() => undefined),
      invoiceReview(locale).catch(() => undefined),
      deliveryReview(locale, now, calendar).catch(() => undefined),
    ]);
  const all: Sources = {
    mail,
    orders,
    bank,
    invoices,
    verteco,
    corrections: edits,
    replies,
  };
  const { sources, postponed } = await splitPostponed(
    getDb().$client,
    all,
    now,
  );
  return { now, sources, postponed, limits, calendar };
}

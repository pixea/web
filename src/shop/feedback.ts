import { adminAccess } from "../db/permissions.ts";
import type { Locales } from "@/i18n/locales";
import { permitted } from "./rewards.ts";

const now = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const visible =
  "publishedAt IS NOT NULL AND withdrawnAt IS NULL AND hiddenAt IS NULL";
const admin = `EXISTS (SELECT 1 FROM user WHERE id=? AND ${adminAccess})`;

export function feedbackStatus(
  db: D1Database,
  orderId: string,
  userId: string,
) {
  return db
    .prepare(
      `
    SELECT f.redeemedBy IS NOT NULL redeemed, f.percent,
      p.permissionVersion, p.withdrawnAt,
      CASE WHEN p.withdrawnAt IS NULL AND p.hiddenAt IS NULL THEN p.excerpt END excerpt
    FROM feedback f LEFT JOIN feedbackPublication p ON p.orderId=f.orderId AND f.userId IS NOT NULL
    WHERE f.orderId=? AND (f.userId=? OR f.userId IS NULL)`,
    )
    .bind(orderId, userId)
    .first<{
      redeemed: number;
      percent: number | null;
      permissionVersion: string | null;
      withdrawnAt: string | null;
      excerpt: string | null;
    }>();
}

export async function withdraw(
  db: D1Database,
  orderId: string,
  userId: string,
) {
  const result = await db
    .prepare(
      `
    UPDATE feedbackPublication SET withdrawnAt=${now}, revision=revision+1
    WHERE orderId=? AND withdrawnAt IS NULL AND EXISTS (
      SELECT 1 FROM feedback f JOIN user u ON u.id=f.userId
      WHERE f.orderId=feedbackPublication.orderId AND f.userId=? AND u.emailVerified IS NOT NULL
    )`,
    )
    .bind(orderId, userId)
    .run();
  return result.meta.changes === 1;
}

export const reviewLimit = 12;

export function reviewQueue(db: D1Database, staff: string, page: number) {
  return db
    .prepare(
      `
    SELECT p.orderId,o.reference,p.locale,p.consentedAt,p.revision,p.excerpt,f.response
    FROM feedbackPublication p JOIN feedback f USING(orderId) JOIN "order" o ON o.id=p.orderId
    WHERE p.withdrawnAt IS NULL AND p.hiddenAt IS NULL
      AND ${permitted} AND p.excerpt IS NULL AND ${admin}
    ORDER BY p.consentedAt DESC,p.orderId LIMIT ? OFFSET ?`,
    )
    .bind(staff, reviewLimit + 1, (page - 1) * reviewLimit)
    .all<{
      orderId: string;
      reference: string;
      locale: Locales;
      consentedAt: string;
      revision: number;
      excerpt: string | null;
      response: string;
    }>();
}

/** Reviews a customer allowed us to publish that nobody has decided on yet. */
export async function waitingReviews(db: D1Database) {
  const row = await db
    .prepare(
      `SELECT count(*) AS waiting
    FROM feedbackPublication p JOIN feedback f USING(orderId)
    WHERE p.withdrawnAt IS NULL AND p.hiddenAt IS NULL AND p.excerpt IS NULL
      AND ${permitted}`,
    )
    .first<{ waiting: number }>();
  return row?.waiting ?? 0;
}

export function anonymous(text: string) {
  return (
    text.trim().length >= 1 &&
    text.length <= 300 &&
    !/[<>@#]|[\p{Cc}\p{Cf}]|(?:www\.|https?:)|[\p{L}\d]\.[\p{L}]{2,}|(?:\p{N}[\s().+/-]*){4}/iu.test(
      text.normalize("NFKC"),
    )
  );
}

export async function reviewResponse(
  db: D1Database,
  staff: string,
  orderId: string,
  revision: number,
  excerpt: string | null,
) {
  if (!Number.isSafeInteger(revision) || revision < 0) return false;
  const eligible = `orderId=? AND revision=? AND withdrawnAt IS NULL AND hiddenAt IS NULL
    AND EXISTS (SELECT 1 FROM feedback f WHERE f.orderId=feedbackPublication.orderId
      AND feedbackPublication.permissionVersion='pixea-quote-'||f.percent||'-v1')
    AND ${admin}`;
  if (excerpt === null) {
    const hidden = await db
      .prepare(
        `
      UPDATE feedbackPublication SET hiddenAt=${now},hiddenBy=?,revision=revision+1
      WHERE ${eligible}`,
      )
      .bind(staff, orderId, revision, staff)
      .run();
    return hidden.meta.changes === 1;
  }
  if (!anonymous(excerpt)) return false;
  const [published] = await db.batch([
    db
      .prepare(
        `
      UPDATE feedbackPublication SET excerpt=?,publishedAt=${now},publishedBy=?,revision=revision+1
      WHERE ${eligible} AND publishedAt IS NULL AND EXISTS (
        SELECT 1 FROM feedback f WHERE f.orderId=feedbackPublication.orderId
          AND instr(f.response,?)>0
      )`,
      )
      .bind(excerpt, staff, orderId, revision, staff, excerpt),
    db
      .prepare(
        `
      UPDATE feedbackPublication SET hiddenAt=${now}, hiddenBy=?, revision=revision+1
      WHERE changes()=1 AND orderId<>? AND ${visible}
        AND locale=(SELECT locale FROM feedbackPublication WHERE orderId=?)`,
      )
      .bind(staff, orderId, orderId),
  ]);
  return published.meta.changes === 1;
}

/** The quote on the public site and the discount its author was offered. */
export async function publicQuote(db: D1Database, locale: Locales) {
  const quote = await db
    .prepare(
      `SELECT p.orderId,p.excerpt,f.percent FROM feedbackPublication p JOIN feedback f USING(orderId)
    WHERE p.locale=? AND ${permitted} AND p.publishedAt IS NOT NULL
      AND p.withdrawnAt IS NULL AND p.hiddenAt IS NULL
    ORDER BY p.publishedAt DESC LIMIT 1`,
    )
    .bind(locale)
    .first<{ orderId: string; excerpt: string; percent: number }>();
  return quote && anonymous(quote.excerpt) ? quote : null;
}
export const publicExcerpt = async (db: D1Database, locale: Locales) =>
  (await publicQuote(db, locale))?.excerpt ?? null;

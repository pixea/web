import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { matchingPrices, productIds } from "../src/shop/customer-prices.ts";
import { bestReward } from "../src/shop/rewards.ts";
import {
  reminderDiscount,
  catalogMatches,
  catalogSnapshot,
} from "../src/shop/discounts.ts";
import { day } from "./storage.mjs";
import { selection } from "./cart-summary.mjs";
import { reminder, stopReminders } from "./reminder.mjs";

function signature(secret, id, email) {
  return createHmac("sha256", secret)
    .update(JSON.stringify(["stop-bag-mail", id, email]))
    .digest("hex");
}

export async function unsubscribe(request, env) {
  const params = new URL(request.url).searchParams;
  if (params.has("code") || params.has("lang"))
    return stopReminders(request, env, params);
  if (request.method !== "POST")
    return new Response(null, { status: 405, headers: { Allow: "POST" } });
  const id = params.get("id"),
    token = params.get("token");
  if (!id || !token || !/^[a-f0-9]{64}$/.test(token))
    return new Response(null, { status: 400 });
  const account = await env.DB.prepare("SELECT email FROM user WHERE id=?")
    .bind(id)
    .first();
  if (
    !account?.email ||
    !timingSafeEqual(
      Buffer.from(token),
      Buffer.from(signature(env.AUTH_SECRET, id, account.email)),
    )
  )
    return new Response(null, { status: 403 });
  await env.DB.prepare(
    "UPDATE user SET reminderLocale=NULL WHERE id=? AND email=?",
  )
    .bind(id, account.email)
    .run();
  return new Response(null, { status: 204 });
}

export function bagStage(saved, now) {
  const age = now - Date.parse(saved);
  if (age >= day && age < 90 * day) return age < 7 * day ? 1 : 7;
}

export const gallerySql = `
SELECT g.id,g.expiresAt,g.ownerLocale locale,u.id recipient,u.email,'owner' kind
FROM gallery g JOIN photographer p ON g.photographerId=p.userId JOIN user u ON u.id=p.userId
WHERE p.enabled AND u.emailVerified IS NOT NULL AND g.share IS NOT NULL AND g.expiresAt<=?
UNION ALL
SELECT g.id,g.expiresAt,r.locale,u.id,u.email,'client' FROM gallery g
JOIN photographer p ON g.photographerId=p.userId
JOIN galleryRecipient r ON r.galleryId=g.id AND r.invitation=g.share
JOIN user u ON u.id=r.userId
WHERE p.enabled AND u.emailVerified IS NOT NULL AND r.downloaded IS NULL AND g.expiresAt<=? AND g.expiresAt>?
`;

export async function notify(env, now, send, failures, daily = true) {
  const db = env.DB;
  const origin =
    env.PIXEA_ENVIRONMENT === "preview"
      ? "https://dev.pixea.sk"
      : "https://pixea.sk";
  async function once(id, email, compose, eligible) {
    if (!email) return;
    const key =
      "mail:" + createHash("sha256").update(JSON.stringify(id)).digest("hex");
    if (
      await db
        .prepare("SELECT 1 FROM retentionLog WHERE key=?")
        .bind(key)
        .first()
    )
      return;
    const { subject, text, html, headers } = await compose();
    if (!(await eligible(key))) return;
    try {
      await send(key, email, subject, text, headers, html);
    } catch {
      console.error("Pixea notice delivery failed", key);
      return;
    }
    await db
      .prepare(
        `INSERT INTO retentionLog VALUES(?,?,'sent','notice')
         ON CONFLICT(key) DO UPDATE SET state='sent' WHERE state='attempted'`,
      )
      .bind(key, now)
      .run();
  }
  if (failures)
    await once(
      ["cleanup", Math.floor(now / day)],
      env.PIXEA_STAFF_EMAIL,
      () => ({
        subject: "Pixea · Photo cleanup failed",
        text: failures + " objects need review.",
      }),
      () => true,
    );
  if (!daily) return;
  const horizon = now + 14 * day;
  const rows = await db.prepare(gallerySql).bind(horizon, horizon, now).all();
  for (const row of rows.results) {
    const { id, recipient, email, expiresAt, kind, locale } = row;
    const expired = expiresAt <= now;
    const sk = locale === "sk";
    const title = expired
      ? sk
        ? "Platnosť galérie skončila"
        : "Gallery expired"
      : sk
        ? "Platnosť galérie čoskoro skončí"
        : "Gallery expiring soon";
    const action =
      kind === "client"
        ? sk
          ? "Fotografie si stiahnite cez pôvodnú pozvánku."
          : "Use your original invitation to download your photos."
        : origin + (sk ? "/sk/galeria/sprava" : "/en/gallery/manage");
    await once(
      [kind, id, recipient, expiresAt, expired],
      email,
      () => ({
        subject: "Pixea · " + title,
        text: title + " · " + new Date(expiresAt).toISOString() + "\n" + action,
      }),
      () =>
        db
          .prepare(
            "SELECT 1 FROM (" +
              gallerySql +
              ") WHERE id=? AND recipient=? AND email=? AND expiresAt=? AND kind=?",
          )
          .bind(horizon, horizon, now, id, recipient, email, expiresAt, kind)
          .first(),
    );
  }
  const bags = await db
    .prepare(
      "SELECT id,email,cart,reminderLocale FROM user WHERE emailVerified IS NOT NULL AND reminderLocale IN ('sk','en','auto') AND cart IS NOT NULL",
    )
    .all();
  for (const { id, email, cart, reminderLocale } of bags.results) {
    const bag = JSON.parse(cart);
    const stage = bagStage(bag.saved, now);
    const files = bag.items?.flatMap((i) => i.files?.items ?? []);
    if (!stage || !bag.id || !files?.length) continue;
    if (!email) continue;
    const locale =
      reminderLocale === "auto"
        ? bag.locale === "en"
          ? "en"
          : "sk"
        : reminderLocale;
    let offer, catalog;
    await once(
      ["bag", id, bag.id, bag.saved, stage],
      email,
      async () => {
        const stop =
          origin +
          "/api/unsubscribe-bag?" +
          new URLSearchParams({
            id,
            token: signature(env.AUTH_SECRET, id, email),
          });
        const summary = await selection(db, bag, locale);
        const candidate = reminderDiscount(
          id,
          email,
          bag,
          summary.catalog,
          now,
        );
        if (
          candidate &&
          !(await db.prepare(bestReward).bind(id).first()) &&
          !(await db
            .prepare(matchingPrices)
            .bind(id, productIds(bag.items))
            .first())
        ) {
          offer = candidate;
          catalog = catalogSnapshot(summary.catalog);
        }
        return {
          ...(await reminder(
            origin,
            locale,
            env.AUTH_SECRET,
            id,
            email,
            bag,
            now,
            summary,
            offer?.saving,
          )),
          headers: {
            "List-Unsubscribe": "<" + stop + ">",
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          },
        };
      },
      async (key) => {
        for (const f of files)
          if (
            !f.s3Key ||
            !Number.isSafeInteger(f.size) ||
            f.size < 1 ||
            (await env.PHOTOS.head("original/" + f.s3Key))?.size !== f.size
          )
            return false;
        // A lost response must not trigger the same optional reminder a day later.
        const reserve = db
          .prepare(
            `INSERT OR IGNORE INTO retentionLog
             SELECT ?,?,'attempted','bag' FROM user
             WHERE id=? AND email=? AND cart=? AND reminderLocale=? AND emailVerified IS NOT NULL
             ${offer ? `AND NOT EXISTS (${bestReward}) AND NOT EXISTS (${matchingPrices}) AND ${catalogMatches}` : ""}
             RETURNING key`,
          )
          .bind(
            key,
            now,
            id,
            email,
            cart,
            reminderLocale,
            ...(offer ? [id, id, productIds(bag.items), catalog] : []),
          );
        if (!offer) return reserve.first();
        const [, issued] = await db.batch([
          reserve,
          db
            .prepare(
              `INSERT INTO retentionLog(key,since,state,reason)
            SELECT ?,?,'offered',? WHERE changes()=1
            ON CONFLICT(key) DO UPDATE SET since=excluded.since,reason=excluded.reason
            WHERE state='offered'`,
            )
            .bind(offer.key, now, offer.proof),
        ]);
        return issued.meta.changes === 1;
      },
    );
  }
}

import { studioAccess } from "../src/db/permissions.ts";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { matchingPrices, productIds } from "../src/shop/customer-prices.ts";
import { bestReward } from "../src/shop/rewards.ts";
import {
  reminderDiscount,
  catalogMatches,
  catalogSnapshot,
} from "../src/shop/discounts.ts";
import { day, sweep } from "./storage.mjs";
import { selection } from "./cart-summary.mjs";
import { contactLinks, defaults, loadShop } from "../src/lib/shop-details.ts";
import { reminder, stopped, stopReminders } from "./reminder.mjs";
import { deadline } from "../src/shop/copy.ts";
import { subscribed, withdraw } from "../src/shop/consent.ts";
import {
  imprint,
  button,
  contactLine,
  letter,
  text,
} from "../src/emails/template.ts";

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
  await withdraw(env.DB, id);
  return new Response(null, { status: 204 });
}

export function bagStage(saved, now) {
  const age = now - Date.parse(saved);
  if (age >= day && age < 90 * day) return age < 7 * day ? 1 : 7;
}

export const gallerySql = `
SELECT g.id,g.expiresAt,g.ownerLocale locale,u.id recipient,u.email,'owner' kind
FROM gallery g JOIN photographer p ON g.photographerId=p.userId JOIN user u ON u.id=p.userId
WHERE ${studioAccess} AND u.emailVerified IS NOT NULL AND g.share IS NOT NULL AND g.expiresAt<=?
UNION ALL
SELECT g.id,g.expiresAt,r.locale,u.id,u.email,'client' FROM gallery g
JOIN photographer p ON g.photographerId=p.userId
JOIN galleryRecipient r ON r.galleryId=g.id AND r.invitation=g.share
JOIN user u ON u.id=r.userId
WHERE ${studioAccess} AND u.emailVerified IS NOT NULL AND r.downloaded IS NULL AND g.expiresAt<=? AND g.expiresAt>?
`;

/** Clients a photographer wants reminded, unless the photos are downloaded. */
export const reminderSql = `
SELECT g.id,g.title,g.clientEmail email,g.expiresAt,g.ownerLocale locale,g.host,g.share,g.password IS NOT NULL password,p.name studio
FROM gallery g JOIN photographer p ON p.userId=g.photographerId
WHERE ${studioAccess} AND g.remind=1 AND g.clientEmail IS NOT NULL AND g.share IS NOT NULL AND g.host IS NOT NULL
  AND g.downloaded IS NULL AND g.expiresAt>? AND g.expiresAt<=?`;

function mailKey(id) {
  return (
    "mail:" + createHash("sha256").update(JSON.stringify(id)).digest("hex")
  );
}

async function cleanupAlert(env, now, send, failed) {
  const db = env.DB;
  const today = "cleanup:" + new Date(now).toISOString().slice(0, 10);
  let pending;
  try {
    if (failed)
      await db
        .prepare(
          `INSERT OR IGNORE INTO retentionLog SELECT ?,?,'pending','cleanup'
           WHERE NOT EXISTS (SELECT 1 FROM retentionLog WHERE key=?)`,
        )
        .bind(today, now, mailKey(["cleanup", Math.floor(now / day)]))
        .run();
    pending = await db
      .prepare(
        `SELECT key,since FROM retentionLog WHERE key GLOB 'cleanup:*'
         AND state='pending' AND reason='cleanup' ORDER BY key LIMIT 1`,
      )
      .first();
  } catch (error) {
    if (!failed) throw error;
    pending = { key: today, since: now };
  }
  if (!pending) return;
  if (!env.PIXEA_STAFF_EMAIL) throw Error("Missing staff address");
  const date = new Date(pending.since).toISOString().slice(0, 10);
  const detail = `Photo cleanup failed on ${date} UTC. Check the scheduled Worker and retentionLog.`;
  await send(
    pending.key,
    env.PIXEA_STAFF_EMAIL,
    "Pixea · Photo cleanup failed",
    detail,
    undefined,
    letter({
      locale: "en",
      shop: await loadShop(db).catch(() => defaults),
      title: "Photo cleanup failed",
      preview: detail,
      content: text(detail),
    }),
  );
  await db
    .prepare(
      "UPDATE retentionLog SET state='sent' WHERE key=? AND state='pending'",
    )
    .bind(pending.key)
    .run();
}

export async function runRetention(env, now, apply, daily, send) {
  let summary;
  try {
    summary = await sweep(env, now, apply);
  } finally {
    if (apply && send)
      try {
        await cleanupAlert(env, now, send, !summary || summary.failed);
      } catch {
        console.error("Pixea cleanup alert could not be confirmed");
      }
  }
  if (daily && send) await notify(env, now, send);
  return summary;
}

async function confirmWithdrawals(db, now, send) {
  await db
    .prepare(
      `DELETE FROM retentionLog
       WHERE key GLOB 'consent:*' AND state='confirmed' AND since<?`,
    )
    .bind(now - 4 * 366 * day)
    .run();
  const { results } = await db
    .prepare(
      `SELECT key,reason FROM retentionLog
       WHERE key GLOB 'consent:*' AND state='withdrawn' ORDER BY since LIMIT 50`,
    )
    .all();
  for (const { key, reason } of results) {
    const { email, locale } = JSON.parse(reason);
    const { subject, text, html } = stopped(locale, await loadShop(db));
    try {
      await send(key, email, subject, text, undefined, html);
    } catch {
      // The next daily run tries again with the same key.
      console.error("Pixea opt-out confirmation failed", key);
      continue;
    }
    await db
      .prepare(
        `UPDATE retentionLog SET state='confirmed',since=?,
         reason=json_set(reason,'$.confirmed',?) WHERE key=? AND state='withdrawn'`,
      )
      .bind(now, now, key)
      .run();
  }
}

export async function notify(env, now, send) {
  const db = env.DB;
  await confirmWithdrawals(db, now, send);
  const shop = await loadShop(db);
  const origin =
    env.PIXEA_ENVIRONMENT === "preview"
      ? "https://dev.pixea.sk"
      : "https://pixea.sk";
  async function once(id, email, compose, eligible) {
    if (!email) return;
    const key = mailKey(id);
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
    const until = deadline(expiresAt, locale);
    const detail = expired
      ? sk
        ? "Fotografie boli dostupné do " + until + "."
        : "The photos were available until " + until + "."
      : sk
        ? "Fotografie si môžete stiahnuť do " + until + "."
        : "You can download the photos until " + until + ".";
    // Clients open the gallery with their own invitation, which we don't keep.
    const invited =
      kind === "client" &&
      (sk
        ? "Otvorte ich cez pôvodnú pozvánku."
        : "Open them with your original invitation.");
    const manage = origin + (sk ? "/sk/galeria/sprava" : "/en/gallery/manage");
    const label = sk ? "Spravovať galérie" : "Manage galleries";
    const help = contactLinks(shop, locale);
    await once(
      [kind, id, recipient, expiresAt, expired],
      email,
      () => ({
        subject: "Pixea · " + title,
        text: [
          title,
          detail,
          invited || label + "\n" + manage,
          contactLine(help),
          imprint(locale, shop).join("\n"),
        ].join("\n\n"),
        html: letter({
          locale,
          shop,
          title,
          preview: detail,
          content:
            text(detail) + (invited ? text(invited) : button(label, manage)),
          links: help,
        }),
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
  const ending = await db
    .prepare(reminderSql)
    .bind(now, now + 7 * day)
    .all();
  for (const row of ending.results) {
    const { id, email, title, studio, locale, expiresAt, host, share } = row;
    const sk = locale === "sk";
    const until = deadline(expiresAt, locale);
    const from = studio || (sk ? "Váš fotograf" : "Your photographer");
    const subject = sk
      ? "Galéria " + title + " čoskoro skončí"
      : "Gallery " + title + " ends soon";
    const detail = sk
      ? `${from}: vaše fotky v galérii ${title} sú dostupné do ${until}.`
      : `${from}: your photos in ${title} are available until ${until}.`;
    const secret = row.password
      ? sk
        ? "Heslo vám dal fotograf."
        : "Your photographer gave you the password."
      : "";
    const why = sk
      ? "Píšeme vám raz, lebo nás o to fotograf požiadal."
      : "We write once, because your photographer asked us to.";
    const link =
      "https://" +
      host +
      (sk ? "/sk/galeria#" : "/en/gallery#") +
      id +
      "." +
      createHmac("sha256", env.AUTH_SECRET)
        .update(id + "." + host + "." + share)
        .digest("base64url");
    const label = sk ? "Otvoriť galériu" : "Open gallery";
    const help = contactLinks(shop, locale);
    await once(
      ["gallery-client", id, expiresAt],
      email,
      () => ({
        subject,
        text: [
          detail,
          secret,
          label + "\n" + link,
          why,
          contactLine(help),
          imprint(locale, shop).join("\n"),
        ]
          .filter(Boolean)
          .join("\n\n"),
        html: letter({
          locale,
          shop,
          title: subject,
          preview: detail,
          content:
            text(detail) +
            (secret && text(secret)) +
            button(label, link) +
            text(why),
          links: help,
        }),
      }),
      () =>
        db
          .prepare(
            "SELECT 1 FROM (" +
              reminderSql +
              ") WHERE id=? AND email=? AND expiresAt=? AND share=?",
          )
          .bind(now, now + 7 * day, id, email, expiresAt, share)
          .first(),
    );
  }
  const bags = await db
    .prepare(
      `SELECT id,email,cart,reminderLocale locale FROM user
       WHERE emailVerified IS NOT NULL AND ${subscribed} AND cart IS NOT NULL`,
    )
    .all();
  for (const { id, email, cart, locale } of bags.results) {
    const bag = JSON.parse(cart);
    const stage = bagStage(bag.saved, now);
    const files = bag.items?.flatMap((i) => i.files?.items ?? []);
    if (!stage || !bag.id || !files?.length) continue;
    if (!email) continue;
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
            shop,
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
            locale,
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

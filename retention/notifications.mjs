import { createHash } from "node:crypto";
import { day } from "./storage.mjs";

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
  async function once(id, email, subject, text, eligible) {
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
    if (!(await eligible())) return;
    try {
      await send(key, email, subject, text);
    } catch {
      console.error("Pixea notice delivery failed", key);
      return;
    }
    await db
      .prepare("INSERT OR IGNORE INTO retentionLog VALUES(?,?,'sent','notice')")
      .bind(key, now)
      .run();
  }
  if (failures)
    await once(
      ["cleanup", Math.floor(now / day)],
      env.PIXEA_STAFF_EMAIL,
      "Pixea · Photo cleanup failed",
      failures + " objects need review.",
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
      "Pixea · " + title,
      title + " · " + new Date(expiresAt).toISOString() + "\n" + action,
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
      "SELECT id,email,cart,reminderLocale FROM user WHERE emailVerified IS NOT NULL AND reminderLocale IN ('sk','en') AND cart IS NOT NULL",
    )
    .all();
  for (const { id, email, cart, reminderLocale: locale } of bags.results) {
    const bag = JSON.parse(cart);
    const stage = bagStage(bag.saved, now);
    const files = bag.items?.flatMap((i) => i.files?.items ?? []);
    if (!stage || !files?.length) continue;
    const sk = locale === "sk";
    const link =
      origin +
      "/" +
      locale +
      "/auth?redirect=" +
      encodeURIComponent(sk ? "/sk/objednavka" : "/en/order");
    await once(
      ["bag", id, bag.id, bag.saved, stage],
      email,
      sk ? "Vaše fotografie sú uložené" : "Your photos are saved",
      (sk
        ? "Pokračujte v objednávke alebo vypnite pripomienky po prihlásení"
        : "Sign in to continue your order or stop reminders") +
        "\n" +
        link,
      async () => {
        for (const f of files)
          if ((await env.PHOTOS.head("original/" + f.s3Key))?.size !== f.size)
            return false;
        return db
          .prepare(
            "SELECT 1 FROM user WHERE id=? AND email=? AND cart=? AND reminderLocale=? AND emailVerified IS NOT NULL",
          )
          .bind(id, email, cart, locale)
          .first();
      },
    );
  }
}

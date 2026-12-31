import getDb from "@/db";
import type { Locales } from "@/i18n/locales";

export async function rememberRecipient(
  id: string,
  userId: string,
  share: string,
  locale: Locales,
) {
  await getDb()
    .$client.prepare(
      `INSERT INTO galleryRecipient(galleryId,userId,invitation,locale)
      SELECT id,?,share,? FROM gallery WHERE id=? AND share=?
      ON CONFLICT(galleryId,userId) DO UPDATE SET
        downloaded=CASE WHEN invitation=excluded.invitation THEN downloaded END,
        invitation=excluded.invitation,locale=excluded.locale
      WHERE invitation<>excluded.invitation OR locale<>excluded.locale`,
    )
    .bind(userId, locale, id, share)
    .run();
}

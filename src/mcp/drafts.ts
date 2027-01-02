import { EncryptJWT, jwtDecrypt } from "jose";
import { z } from "zod";
import { readCart } from "@/db/cart";
import { originals, sharedGallery } from "@/studios/server";
import { selectPhotos } from "@/studios/delivery";
import { db, sign, type Grant } from "./oauth";
import { Problem, required } from "./tools";

const line = z.string().max(160);
const address = {
  street: line,
  city: line,
  additional: z.string().max(100).default(""),
  zip: z.string().max(6),
};
export const deliveryDraft = z.strictObject({
  email: z.string().max(254),
  recipient: line.optional(),
  phone: z.string().max(32),
  delivery: z.enum(["courier", "zbox", "personal"]),
  payment: z.enum(["collection", "transfer"]),
  point: line.default(""),
  address: z.strictObject(address),
  separate: z.boolean().optional(),
  unpriced: z.boolean().optional(),
  billing: z
    .strictObject({
      ...address,
      name: line,
      country: z.literal("SK"),
      type: z.enum(["private", "business"]),
      companyId: line.optional(),
      taxId: line.optional(),
      vatId: line.optional(),
    })
    .optional(),
});
export const favourites = z.array(z.int().nonnegative()).max(500);
export const target = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("checkout"), cartId: z.uuid() }),
  z.object({
    kind: z.literal("favourites"),
    galleryId: z.uuid(),
    revision: z.int().nonnegative(),
  }),
]);
const key = () => Buffer.from(sign("customer draft encryption"), "base64url");
type Destination = z.infer<typeof target>;

// A browser explicitly exchanges a draft with one selected, active grant.
// No checkout consent, cookies or access tokens are transferred.
export async function exchangeDraft(
  grant: Grant,
  dest: Destination,
  input?: unknown,
) {
  if (grant.server !== "customer") throw new Problem("Connect as a customer.");
  let topic: string;
  let data;
  if (dest.kind === "checkout") {
    const cart = required(await readCart());
    if (cart.access || cart.content.id !== dest.cartId)
      throw new Problem("Cart changed. Refresh first.");
    topic = "checkout:" + dest.cartId;
    if (input !== undefined && input !== null)
      data = deliveryDraft.parse(input);
  } else {
    const { gallery } = required(await sharedGallery(dest.galleryId));
    if (gallery.revision !== dest.revision)
      throw new Problem("Gallery changed.");
    topic = "favourites:" + gallery.id + ":" + gallery.revision;
    if (input !== undefined && input !== null) {
      data = favourites.parse(input);
      if (
        data.length &&
        !selectPhotos(await originals(gallery.id), data.join(","))
      )
        throw new Problem("Use ascending, distinct photo indexes.");
    }
  }
  const d = db(),
    now = Date.now();
  const audience = grant.id + ":" + topic;
  if (input === undefined) {
    const row = await d
      .prepare(
        "SELECT payload,expires FROM mcpDraft WHERE grantId=? AND topic=? AND expires>?",
      )
      .bind(grant.id, topic, now)
      .first<{ payload: string; expires: number }>();
    if (!row) return { draft: null };
    const { payload } = await jwtDecrypt(row.payload, key(), { audience });
    return { draft: payload.value, expires: row.expires };
  }
  if (input === null) {
    await d
      .prepare("DELETE FROM mcpDraft WHERE grantId=? AND topic=?")
      .bind(grant.id, topic)
      .run();
    return { cleared: true };
  }
  const expires = Math.min(grant.expires, now + 86400000);
  const encrypted = await new EncryptJWT({ value: data })
    .setProtectedHeader({ alg: "dir", enc: "A256GCM" })
    .setAudience(audience)
    .setExpirationTime(Math.ceil(expires / 1000))
    .encrypt(key());
  await d.batch([
    d.prepare("DELETE FROM mcpDraft WHERE expires<=?").bind(now),
    d
      .prepare(
        "INSERT INTO mcpDraft (grantId,topic,payload,expires) VALUES (?,?,?,?) ON CONFLICT(grantId,topic) DO UPDATE SET payload=excluded.payload,expires=excluded.expires",
      )
      .bind(grant.id, topic, encrypted, expires),
  ]);
  return { saved: true, expires };
}

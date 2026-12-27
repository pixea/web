import { estimateMaterials } from "./materials.ts";
import type { ActiveCart } from "@/db/cart";
import type { Product } from "@/db/schema";
import { bestReward, rewardTestsEnabled, type Reward } from "./rewards.ts";
import type { Snapshot } from "./model";

export async function commitOrder(
  db: D1Database,
  cart: ActiveCart,
  account: string,
  owner: string,
  checkoutKey: string,
  snapshot: Snapshot,
  products: Product[],
  award: Reward | null = null,
) {
  const estimates = snapshot.lines.flatMap(({ item, quantity }) => {
    const product = products.find((p) => p.id === item.productId);
    return estimateMaterials(product?.materialRules, item, quantity) ?? [];
  });
  const id = crypto.randomUUID();
  const reference = String(
    crypto.getRandomValues(new Uint32Array(1))[0],
  ).padStart(10, "0");
  const user = cart.source === "user";
  const resume = cart.access?.resume;
  if (
    cart.access &&
    (!user ||
      !resume ||
      award ||
      resume.email.toLowerCase() !== snapshot.checkout.email)
  )
    return null;
  const cartOwner = resume && user ? cart.userId : account;
  if (award && !rewardTestsEnabled()) return null;
  if (snapshot.reward && (!user || award?.percent !== snapshot.reward.percent))
    return null;
  const { email, phone, delivery, address } = snapshot.checkout;
  const matches = user
    ? 'SELECT 1 FROM "user" WHERE id=? AND cart=?' +
      (resume ? " AND email=? AND emailVerified IS NOT NULL" : "")
    : 'SELECT 1 FROM "guest-cart" WHERE id=? AND content=?';
  const insert = db
    .prepare(
      `
    INSERT INTO "order" (id,reference,checkoutKey,owner,snapshot,total,email,phone,userId,items,delivery,deliveryAddress,materialEstimates)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (${matches})
    AND (SELECT json_array(orderId,percent) FROM (${bestReward})) IS ?
    AND NOT EXISTS (
      SELECT 1 FROM json_each(?) j LEFT JOIN product p ON p.id=json_extract(j.value,'$.id')
      WHERE p.id IS NULL OR p.status!='active' OR json(p.pricing)!=json_extract(j.value,'$.pricing')
      OR json(p.size)!=json_extract(j.value,'$.size') OR json(p.files)!=json_extract(j.value,'$.files')
      OR json(p.materialRules) IS NOT json_extract(j.value,'$.materialRules')
      OR json(p.configuration)!=json_extract(j.value,'$.configuration') OR json(p.name)!=json_extract(j.value,'$.name')
    )`,
    )
    .bind(
      id,
      reference,
      checkoutKey,
      owner,
      JSON.stringify(snapshot),
      snapshot.total,
      email,
      phone,
      user && !resume ? account : null,
      JSON.stringify(snapshot.lines.map((line) => line.item)),
      JSON.stringify({
        type: delivery === "zbox" ? "pickup" : "courier",
        destination: snapshot.destination,
      }),
      JSON.stringify({ ...address, country: "SK" }),
      JSON.stringify(estimates),
      cartOwner,
      JSON.stringify(cart.content),
      ...(resume ? [resume.email] : []),
      user && !resume && rewardTestsEnabled() ? account : null,
      award ? JSON.stringify([award.orderId, award.percent]) : null,
      JSON.stringify(
        products.map(
          ({
            id,
            pricing,
            size,
            files,
            configuration,
            name,
            materialRules,
          }) => ({
            id,
            pricing,
            size,
            files,
            configuration,
            name,
            materialRules,
          }),
        ),
      ),
    );
  const consume = user
    ? db
        .prepare(
          'UPDATE "user" SET cart=NULL WHERE id=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)',
        )
        .bind(cartOwner, id)
    : db
        .prepare(
          'UPDATE "guest-cart" SET content=? WHERE id=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)',
        )
        .bind(
          JSON.stringify({
            id: crypto.randomUUID(),
            saved: new Date().toISOString(),
          }),
          account,
          id,
        );
  const [accepted] = await db.batch([
    insert,
    consume,
    ...(award && snapshot.reward
      ? [
          db
            .prepare(
              `UPDATE feedback SET redeemedBy=?
        WHERE orderId=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)`,
            )
            .bind(id, award.orderId, id),
        ]
      : []),
    ...[0, 1].map((staff) =>
      db
        .prepare(
          'INSERT INTO outbox (id,orderId,staff,status,revision) SELECT ?,id,?,status,0 FROM "order" WHERE id=?',
        )
        .bind(crypto.randomUUID(), staff, id),
    ),
  ]);
  return accepted.meta.changes === 1 ? id : null;
}

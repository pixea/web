import {
  allocateStudio,
  matchesGrant,
  studioSnapshot,
  type StudioQuote,
} from "./studio-pricing.ts";
import { quoteItem } from "../utils/pricing.ts";
import {
  applyDiscount,
  catalogMatches,
  catalogSnapshot,
  reminderDiscount,
  reminderLifetime,
} from "./discounts.ts";
import {
  priceSnapshot,
  priceKey,
  productIds,
  type CustomerPrice,
} from "./customer-prices.ts";
import { estimateMaterials } from "./materials.ts";
import type { ActiveCart } from "@/db/cart";
import type { Product } from "@/db/schema";
import { applyReward, checkoutReward, type Reward } from "./rewards.ts";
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
  prices: CustomerPrice[] = [],
  studio: StudioQuote = { grants: [], prices: [] },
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
  if (
    (award || prices.length) &&
    (!user || cart.userId !== account || cart.access)
  )
    return null;
  const { email, phone, delivery, address } = snapshot.checkout;
  const reward = snapshot.reward;
  const hasStudio = studio.prices.length > 0;
  let margins: ReturnType<typeof allocateStudio>["margins"] = [];
  if (hasStudio) {
    if (
      award ||
      prices.length ||
      !studio.grants.length ||
      snapshot.lines.length !== cart.content.items?.length
    )
      return null;
    const inputs = new Map(cart.content.items.map((item) => [item.id, item]));
    if (
      inputs.size !== cart.content.items.length ||
      new Set(studio.grants.map((g) => g.item)).size !== studio.grants.length ||
      studio.grants.some((g) => !matchesGrant(g, inputs.get(g.item)))
    )
      return null;
    const bases = [];
    for (const [i, line] of snapshot.lines.entries()) {
      const input = cart.content.items[i];
      const q = quoteItem(
        products.find((p) => p.id === input.productId),
        input,
      );
      if (
        !q.ok ||
        q.item.id !== line.item.id ||
        line.customerPercent !== undefined ||
        line.galleryDiscountCents !== undefined
      )
        return null;
      bases.push({
        ...line,
        item: q.item,
        cents: q.cents,
        beforeReward: undefined,
        galleryPercent: undefined,
      });
    }
    const expected = allocateStudio(bases, studio.prices);
    const total = expected.lines.reduce(
      (sum, l) => sum + l.cents,
      snapshot.deliveryFee + snapshot.paymentFee,
    );
    if (
      total !== snapshot.total ||
      JSON.stringify(expected.reward) !== JSON.stringify(reward) ||
      expected.lines.some(
        (l, i) =>
          l.cents !== snapshot.lines[i].cents ||
          l.beforeReward !== snapshot.lines[i].beforeReward ||
          l.galleryPercent !== snapshot.lines[i].galleryPercent ||
          JSON.stringify(l.item) !== JSON.stringify(snapshot.lines[i].item),
      )
    )
      return null;
    margins = expected.margins;
  } else if (snapshot.lines.some((l) => l.galleryPercent !== undefined))
    return null;
  const original = snapshot.lines.map(
    ({ beforeReward, customerPercent, ...line }) => ({
      ...line,
      cents: beforeReward ?? line.cents,
      ...(customerPercent !== undefined && {
        item: { ...line.item, price: (beforeReward ?? line.cents) / 100 },
      }),
    }),
  );
  const agreed = applyDiscount(
    original,
    prices.length
      ? { source: "customer", reason: "agreed-price", prices }
      : null,
  );
  if (agreed.reward && (award || reward?.source !== "customer")) return null;
  const offer =
    reward?.source === "reminder" && reward.expiresAt
      ? reminderDiscount(
          cartOwner,
          email,
          cart.content,
          products,
          reward.expiresAt - reminderLifetime,
        )
      : undefined;
  if (!hasStudio) {
    if (reward?.source === "reminder") {
      if (
        !offer ||
        !user ||
        award ||
        !reward.expiresAt ||
        reward.expiresAt <= Date.now() ||
        offer.saving.percent !== reward.percent ||
        offer.saving.reason !== reward.reason ||
        offer.saving.cents !== reward.cents ||
        offer.saving.eligible !== reward.eligible ||
        offer.lines.length !== snapshot.lines.length ||
        snapshot.lines.some(
          (line, i) =>
            line.galleryDiscountCents ||
            line.beforeReward !== offer.lines[i].beforeReward ||
            line.cents !== offer.lines[i].cents,
        ) ||
        snapshot.total !==
          snapshot.lines.reduce(
            (sum, line) => sum + line.cents,
            snapshot.deliveryFee + snapshot.paymentFee,
          )
      )
        return null;
    } else if (reward) {
      if (
        !user ||
        (reward.source !== "feedback" && reward.source !== "customer")
      )
        return null;
      const priced = agreed.reward ? agreed : applyReward(original, award);
      if (
        !priced.reward ||
        reward.source !== priced.reward.source ||
        reward.percent !== priced.reward.percent ||
        reward.reason !== priced.reward.reason ||
        reward.eligible !== priced.reward.eligible ||
        reward.cents !== priced.reward.cents ||
        reward.expiresAt !== undefined ||
        priced.lines.some(
          (line, i) =>
            line.cents !== snapshot.lines[i].cents ||
            line.beforeReward !== snapshot.lines[i].beforeReward ||
            line.customerPercent !== snapshot.lines[i].customerPercent,
        ) ||
        snapshot.total !==
          priced.lines.reduce(
            (sum, line) => sum + line.cents,
            snapshot.deliveryFee + snapshot.paymentFee,
          )
      )
        return null;
    } else if (
      snapshot.lines.some(
        (line) =>
          line.beforeReward !== undefined || line.customerPercent !== undefined,
      )
    )
      return null;
  }
  const matches = user
    ? 'SELECT 1 FROM "user" WHERE id=? AND cart=?' +
      (resume ? " AND email=? AND emailVerified IS NOT NULL" : "")
    : 'SELECT 1 FROM "guest-cart" WHERE id=? AND content=?';
  const insert = db
    .prepare(
      `
    INSERT INTO "order" (id,reference,checkoutKey,owner,snapshot,total,email,phone,userId,delivery,deliveryAddress,materialEstimates)
    SELECT ?,?,?,?,?,?,?,?,?,?,?,? WHERE EXISTS (${matches})
    ${studio.grants.length ? "AND (" + studioSnapshot + ")=?" : ""}
    AND (${priceSnapshot})=?
    AND (SELECT json_array(orderId,percent) FROM (${checkoutReward()})) IS ?
    AND ${catalogMatches}
    ${
      offer
        ? `AND EXISTS (
      SELECT 1 FROM retentionLog l JOIN user u ON u.id=?
      WHERE l.key=? AND l.state='offered' AND l.reason=? AND l.since=?
      AND l.since+?>unixepoch('subsec')*1000 AND u.emailVerified IS NOT NULL AND lower(u.email)=?
    )`
        : ""
    }`,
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
      JSON.stringify({
        type: delivery !== "courier" ? "pickup" : "courier",
        destination: snapshot.destination,
      }),
      JSON.stringify({ ...address, country: "SK" }),
      JSON.stringify(estimates),
      cartOwner,
      JSON.stringify(cart.content),
      ...(resume ? [resume.email] : []),
      ...(studio.grants.length
        ? [JSON.stringify(studio.grants), JSON.stringify(studio.prices)]
        : []),
      user && !resume && !hasStudio ? account : null,
      productIds(cart.content.items),
      priceKey(prices),
      user && !resume && !hasStudio && !agreed.reward ? account : null,
      award ? JSON.stringify([award.orderId, award.percent]) : null,
      catalogSnapshot(products),
      ...(offer
        ? [
            cartOwner,
            offer.key,
            offer.proof,
            offer.since,
            reminderLifetime,
            email,
          ]
        : []),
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
    ...(margins.length
      ? [
          db
            .prepare(
              `
      INSERT INTO studioMargin(orderId,itemId,photographerId,galleryId,percent,base,cents)
      SELECT o.id, j.value ->> '$.itemId', j.value ->> '$.photographerId', j.value ->> '$.galleryId',
        j.value ->> '$.percent',j.value ->> '$.base',j.value ->> '$.cents'
      FROM "order" o, json_each(?) j WHERE o.id=?
    `,
            )
            .bind(JSON.stringify(margins), id),
        ]
      : []),
    db
      .prepare(
        `INSERT OR IGNORE INTO orderPhoto(objectKey,orderId)
      SELECT json_extract(f.value,'$.s3Key'),o.id FROM "order" o,
        json_each(o.snapshot,'$.lines') l,json_each(l.value,'$.item.files.items') f
      WHERE o.id=?`,
      )
      .bind(id),
    ...(offer
      ? [
          db
            .prepare(
              `UPDATE retentionLog SET state='redeemed' WHERE key=? AND EXISTS (SELECT 1 FROM "order" WHERE id=?)`,
            )
            .bind(offer.key, id),
        ]
      : []),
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
          'INSERT INTO outbox (id,orderId,staff,status,revision,created) SELECT ?,id,?,status,0,created FROM "order" WHERE id=?',
        )
        .bind(crypto.randomUUID(), staff, id),
    ),
  ]);
  return accepted.meta.changes === 1 ? id : null;
}

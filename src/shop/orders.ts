import { galleryPricing } from "@/studios/rates";
import { allocateStudio } from "./studio-pricing";
import { createHash } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import type { Session } from "next-auth";
import { auth } from "@/auth";
import getDb from "@/db";
import { guestCartId, type ActiveCart } from "@/db/cart";
import { orders, products, type Order, type Product } from "@/db/schema";
import {
  applyDiscount,
  offerKey,
  reminderDiscount,
  reminderLifetime,
} from "./discounts";
import { customerPrices } from "./customer-prices";
import { storefrontName } from "./print-products";
import { quoteItem } from "@/utils/pricing";
import { getPhotos, ownsPhoto } from "@/utils/s3";
import { applyReward, checkoutReward, type Reward } from "./rewards";
import type { Line, Snapshot } from "./model";

export function digest(value: unknown) {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

export async function buyer() {
  const user = (await auth())?.user;
  if (user?.id)
    return { account: user.id, owner: digest(["user", user.id]), user };
  const guest = await guestCartId();
  if (guest)
    return { account: guest, owner: digest(["guest", guest]), user: undefined };
}

export type AcceptedOrder = Order & {
  snapshot: Snapshot;
  reference: string;
  total: number;
};

export async function findOrder(id: string) {
  const order = await getDb().query.orders.findFirst({
    where: eq(orders.id, id),
  });
  if (order?.snapshot && order.reference && order.total != null)
    return order as AcceptedOrder;
}

function accountOwns(
  order: Pick<Order, "userId" | "email">,
  user: Session["user"],
) {
  if (!user.verified || !user.id) return false;
  return order.userId
    ? order.userId === user.id
    : order.email === user.email?.toLowerCase();
}

export async function accountOrder(id: string, user: Session["user"]) {
  const order = await findOrder(id);
  if (order && accountOwns(order, user)) return order;
}

export async function personalPayment(id: string) {
  const session = await buyer();
  if (!session) return null;
  const order = await getDb().query.orders.findFirst({
    columns: {
      userId: true,
      email: true,
      owner: true,
      paid: true,
      cancelledAt: true,
    },
    where: eq(orders.id, id),
  });
  if (!order || order.cancelledAt) return null;
  const owns = session.user
    ? accountOwns(order, session.user)
    : !order.userId && order.owner === session.owner;
  return owns ? order.paid : null;
}

export async function personalOrder(id: string) {
  const session = await buyer();
  if (!session) return;
  if (session.user) return accountOrder(id, session.user);
  const order = await findOrder(id);
  if (order && !order.userId && order.owner === session.owner) return order;
}

export function options(
  product: Product,
  item: Line["item"],
  locale: "en" | "sk",
) {
  return product.configuration.flatMap((option, i) => {
    const value = item.configuration[i]?.value;
    if (!value) return [];
    const label =
      option.type === "radio-card"
        ? option.options.find((o) => o.id === value)?.name[locale]
        : value;
    return [option.name[locale] + " · " + label];
  });
}

export async function quoteCart(cart: ActiveCart) {
  const items = cart.content.items;
  if (!items?.length) return;
  const ids = [...new Set(items.map((item) => item.productId ?? ""))];
  const catalog = await getDb()
    .select()
    .from(products)
    .where(inArray(products.id, ids));
  return priceCart(reviewCart(cart, catalog));
}

// The display lines and the order revision must describe the very same read.
export function reviewCart(cart: ActiveCart, catalog: Product[]) {
  const lines = (cart.content.items ?? []).map((item) => {
    const product = catalog.find((entry) => entry.id === item.productId);
    return { item, product, quote: quoteItem(product, item) };
  });
  return { cart, catalog, lines };
}

export async function priceCart(review: ReturnType<typeof reviewCart>) {
  const { cart, catalog } = review;
  const items = cart.content.items;
  if (!items?.length) return;
  const lines: Line[] = [];
  for (const { product, quote: q } of review.lines) {
    if (!product) return;
    if (!q.ok) return;
    const { item, quantity, cents, perPhoto } = q;
    lines.push({
      item,
      quantity,
      cents,
      perPhoto,
      name: storefrontName(product.name),
      options: {
        en: options(product, item, "en"),
        sk: options(product, item, "sk"),
      },
    });
  }
  const studio = await galleryPricing(items);
  if (studio.prices.length) {
    const { lines: priced, reward } = allocateStudio(lines, studio.prices);
    const subtotal = priced.reduce((sum, line) => sum + line.cents, 0);
    if (!Number.isSafeInteger(subtotal)) return;
    const revision = digest([
      cart.source,
      cart.content.id,
      cart.content.saved,
      priced,
      studio.prices,
    ]);
    return {
      catalog,
      lines: priced,
      reward,
      award: null,
      prices: [],
      studio,
      subtotal,
      revision,
    };
  }
  const prices =
    cart.source === "user" && !cart.access
      ? await customerPrices(getDb().$client, cart.userId, items)
      : [];
  const agreed = applyDiscount(
    lines,
    prices.length
      ? { source: "customer", reason: "agreed-price", prices }
      : null,
  );
  const award =
    !agreed.reward && cart.source === "user" && !cart.access
      ? await getDb()
          .$client.prepare(checkoutReward())
          .bind(cart.userId)
          .first<Reward>()
      : null;
  let priced = agreed.reward ? agreed : applyReward(lines, award);
  if (!agreed.reward && !award && cart.source === "user") {
    const row = await getDb()
      .$client.prepare(
        `
      SELECT l.since,l.reason,u.email FROM retentionLog l JOIN user u ON u.id=?
      WHERE l.key=? AND l.state='offered' AND l.since>? AND u.emailVerified IS NOT NULL
      AND NOT EXISTS (${checkoutReward()})
    `,
      )
      .bind(
        cart.userId,
        offerKey(cart.userId, cart.content),
        Date.now() - reminderLifetime,
        cart.access ? null : cart.userId,
      )
      .first<{ since: number; reason: string; email: string }>();
    if (row?.email) {
      const discount = reminderDiscount(
        cart.userId,
        row.email,
        cart.content,
        catalog,
        row.since,
      );
      if (discount && discount.proof === row.reason)
        priced = applyDiscount(lines, discount.offer);
    }
  }
  const subtotal = priced.lines.reduce((sum, line) => sum + line.cents, 0);
  if (!Number.isSafeInteger(subtotal)) return;
  const revision = digest([
    cart.source,
    cart.content.id,
    cart.content.saved,
    priced.lines,
    ...(prices.length ? [prices] : []),
    ...(award ? [award] : []),
    ...(priced.reward?.expiresAt ? [priced.reward] : []),
  ]);
  return { catalog, ...priced, award, prices, studio, subtotal, revision };
}

export async function originalsPresent(cart: ActiveCart, lines: Line[]) {
  const photos = lines.flatMap((line) => line.item.files.items);
  const bucket = getPhotos();
  for (let i = 0; i < photos.length; i += 8) {
    const checked = await Promise.all(
      photos
        .slice(i, i + 8)
        .map(
          async (file) =>
            ownsPhoto(cart, file.s3Key) &&
            (await bucket.head("original/" + file.s3Key))?.size === file.size,
        ),
    );
    if (checked.includes(false)) return false;
  }
  return true;
}

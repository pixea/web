import { createHash } from "node:crypto";
import type { Product } from "@/db/schema";
import type { ShoppingCart } from "@/db/validation";
import { quoteItem } from "../utils/pricing.ts";
import type { Line, Saving } from "./model.ts";

export type Discount = {
  source: "reminder" | "feedback";
  reason: string;
  percent: number;
  printsOnly: boolean;
  expiresAt?: number;
};

export const reminderLifetime = 48 * 60 * 60 * 1000;

function fingerprint(data: unknown) {
  return createHash("sha256").update(JSON.stringify(data)).digest("hex");
}

function hasSaving(value: object) {
  return Object.entries(value).some(
    ([key, amount]) =>
      !!amount && /discount|beforeReward|reward|promotion|coupon/i.test(key),
  );
}

export function applyDiscount(
  lines: Line[],
  offer: Discount | null,
): { lines: Line[]; reward?: Saving } {
  if (
    !offer ||
    !Number.isInteger(offer.percent) ||
    offer.percent < 1 ||
    offer.percent > 99 ||
    lines.some(
      (line) =>
        hasSaving(line) ||
        hasSaving(line.item) ||
        !Number.isSafeInteger(line.cents) ||
        line.cents <= 0,
    )
  )
    return { lines };
  let eligible = 0;
  let cents = 0;
  const discounted = lines.map((line) => {
    if (offer.printsOnly && !line.perPhoto) return line;
    eligible += line.cents;
    const total = Math.round((eligible * offer.percent) / 100);
    const net = line.cents - (total - cents);
    cents = total;
    return {
      ...line,
      beforeReward: line.cents,
      cents: net,
      item: { ...line.item, price: net / 100 },
    };
  });
  if (!cents || eligible > 2147483647) return { lines };
  const { percent, source, reason, expiresAt } = offer;
  return {
    lines: discounted,
    reward: {
      percent,
      eligible,
      cents,
      source,
      reason,
      ...(expiresAt && { expiresAt }),
    },
  };
}

export function offerKey(account: string, cart: ShoppingCart) {
  return "offer:" + fingerprint([account, cart.id]);
}

export function reminderDiscount(
  account: string,
  email: string,
  cart: ShoppingCart,
  catalog: Product[],
  since: number,
) {
  if (!cart.items?.length || hasSaving(cart) || !Number.isSafeInteger(since))
    return;
  const lines: Line[] = [];
  for (const item of cart.items) {
    if (item.needsConfirmation || hasSaving(item) || item.pricing?.formula)
      return;
    const product = catalog.find((p) => p.id === item.productId);
    if (!product) return;
    const quote = quoteItem(product, item);
    if (
      !quote.ok ||
      (item.price != null && quote.cents !== Math.round(item.price * 100))
    )
      return;
    lines.push({ ...quote, name: product.name, options: { sk: [], en: [] } });
  }
  const offer: Discount = {
    source: "reminder",
    reason: "saved-cart",
    percent: 5,
    printsOnly: true,
    expiresAt: since + reminderLifetime,
  };
  const priced = applyDiscount(lines, offer);
  if (!priced.reward) return;
  return {
    key: offerKey(account, cart),
    proof: fingerprint([
      email.toLowerCase(),
      offer.source,
      offer.reason,
      offer.percent,
      offer.printsOnly,
    ]),
    saving: priced.reward,
    lines: priced.lines,
    offer,
    since,
  };
}

export const catalogMatches = `NOT EXISTS (
      SELECT 1 FROM json_each(?) j LEFT JOIN product p ON p.id=json_extract(j.value,'$.id')
      WHERE p.id IS NULL OR p.status!='active' OR json(p.pricing)!=json_extract(j.value,'$.pricing')
      OR json(p.size)!=json_extract(j.value,'$.size') OR json(p.files)!=json_extract(j.value,'$.files')
      OR json(p.materialRules) IS NOT json_extract(j.value,'$.materialRules')
      OR json(p.configuration)!=json_extract(j.value,'$.configuration') OR json(p.name)!=json_extract(j.value,'$.name')
    )`;

export function catalogSnapshot(products: Product[]) {
  return JSON.stringify(
    products.map(
      ({ id, pricing, size, files, configuration, name, materialRules }) => ({
        id,
        pricing,
        size,
        files,
        configuration,
        name,
        materialRules,
      }),
    ),
  );
}

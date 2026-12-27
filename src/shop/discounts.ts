import { createHash } from "node:crypto";
import type { Product } from "@/db/schema";
import type { ShoppingCart } from "@/db/validation";
import { quoteItem } from "../utils/pricing.ts";
import type { Line, Saving } from "./model.ts";
import { reduction, type CustomerPrice } from "./customer-prices.ts";

export type Discount =
  | {
      source: "reminder" | "feedback";
      reason: string;
      percent: number;
      printsOnly: boolean;
      expiresAt?: number;
    }
  | { source: "customer"; reason: "agreed-price"; prices: CustomerPrice[] };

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
    lines.some(
      (line) =>
        hasSaving(line) ||
        hasSaving(line.item) ||
        !Number.isSafeInteger(line.cents) ||
        line.cents <= 0,
    )
  )
    return { lines };
  const agreements =
    offer.source === "customer"
      ? new Map(offer.prices.map((p) => [p.productId, p.percent]))
      : null;
  const totals = new Map<string, number>();
  const percentages = new Set<number>();
  let eligible = 0;
  let cents = 0;
  const discounted = lines.map((line) => {
    const key = agreements ? line.item.productId : "";
    const percent =
      offer.source === "customer"
        ? agreements?.get(key)
        : offer.printsOnly && !line.perPhoto
          ? undefined
          : offer.percent;
    if (!percent || !Number.isInteger(percent) || percent < 1 || percent > 99)
      return line;
    const previous = totals.get(key) ?? 0;
    const amount = reduction(line.cents, percent, previous);
    totals.set(key, previous + line.cents);
    eligible += line.cents;
    cents += amount;
    percentages.add(percent);
    const net = line.cents - amount;
    return {
      ...line,
      ...(agreements && { customerPercent: percent }),
      beforeReward: line.cents,
      cents: net,
      item: { ...line.item, price: net / 100 },
    };
  });
  if (!cents || eligible > 2147483647) return { lines };
  const { reason } = offer;
  if (offer.source === "customer")
    return {
      lines: discounted,
      reward: {
        source: "customer",
        reason,
        eligible,
        cents,
        ...(percentages.size === 1 && { percent: [...percentages][0] }),
      },
    };
  return {
    lines: discounted,
    reward: {
      source: offer.source,
      reason,
      eligible,
      cents,
      percent: offer.percent,
      ...(offer.expiresAt && { expiresAt: offer.expiresAt }),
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

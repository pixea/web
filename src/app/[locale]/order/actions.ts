"use server";
import { getLocale } from "next-intl/server";
import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { editCart, readCart } from "@/db/cart";
import { choicesSchema } from "@/db/validation";
import { bag, catalog, normalize, customer } from "@/shop/bag";
import { configure } from "@/shop/pricing";
import { checkoutSchema, totals, type Snapshot } from "@/shop/model";
import { merchant, payCode } from "@/shop/payment";
import { rates, reward } from "@/shop/delivery";
import { commitOrder } from "@/shop/submit";
import { flush } from "@/shop/mail";

export async function edit(id: string, revision: number, input: unknown) {
  const { owner } = await customer();
  if (!owner) return null;
  const products = await catalog();
  const result = choicesSchema.safeParse(input);
  if (input !== null && !result.success) return null;
  await editCart((cart) => {
    const current = cart.items?.find((row) => row.id === id);
    if (!current || (current.revision ?? 0) !== revision)
      throw new Error("Refresh cart");
    if (!result.success) {
      cart.items = cart.items?.filter((row) => row.id !== id);
      return;
    }
    const data = result.data;
    const product = products.find((p) => p.id === data.productId);
    if (!product) throw new Error("Unavailable product");
    const originals = new Map(
      normalize(current).files.items.map((f) => [f.id, f]),
    );
    const items = data.files.items.map((f) => {
      const photo = originals.get(f.id);
      if (!photo) throw new Error("Unknown photo");
      originals.delete(f.id);
      return { ...photo, pieces: f.pieces };
    });
    const item = configure(product, {
      ...data,
      productId: current.productId ?? "",
      files: { ...data.files, items },
    });
    Object.assign(current, item, { revision: revision + 1 });
    delete current.price;
    delete current.pricing;
  });
  refresh();
  return true;
}

export async function submit(
  input: unknown,
  review: { id: string; revision: number; quote: { price: number } | null }[],
  amount: number,
) {
  const result = checkoutSchema.safeParse(input);
  const { owner, email, reduction } = await customer();
  if (
    !owner ||
    !result.success ||
    !z
      .array(z.object({ id: z.string().min(1), revision: z.number().int() }))
      .safeParse(review).success
  )
    return;
  const checkout = result.data;
  const rate = rates()[checkout.delivery];
  const transfer = checkout.payment === "transfer";
  const bank = transfer ? merchant() : undefined;
  if (!rate || (transfer ? !bank : rate.cod === null)) return;
  const fees = { shipping: rate.shipping, cod: transfer ? 0 : rate.cod! };
  const cart = await readCart();
  if (!cart) return;
  const current = await bag(cart.content, await catalog(), reduction);
  if (
    !current.length ||
    current.length !== review.length ||
    current.some(
      (r, i) =>
        !r.quote?.ready ||
        r.id !== review[i].id ||
        r.revision !== review[i].revision ||
        r.quote.price !== review[i].quote?.price,
    )
  )
    return;
  const discount = email === checkout.email ? await reward(email) : undefined;
  const quotes = current.map((r) => r.quote!);
  const { total, discounts } = totals(
    quotes,
    fees.shipping,
    fees.cod,
    discount?.percent ?? 0,
  );
  if (total !== amount || total <= 0) return;
  const reference = String(
    1000000000 + crypto.getRandomValues(new Uint32Array(1))[0],
  );
  if (bank) payCode(bank, total, reference);
  const snapshot: Snapshot = {
    checkout,
    bank,
    fees,
    locale: (await getLocale()) === "sk" ? "sk" : "en",
    notes: [],
    lines: quotes.map((q, i) => ({
      ...q,
      id: current[i].id,
      source: current[i].source,
      actual: null,
      discount: discounts[i],
    })),
  };
  const id = await commitOrder(
    owner,
    cart,
    snapshot,
    total,
    reference,
    discounts.some((d) => d > 0) ? (discount?.orderId ?? null) : null,
  );
  if (!id) return;
  after(() => flush(id));
  return { id, reference };
}

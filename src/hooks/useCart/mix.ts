"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import getDb from "@/db";
import { editCart, readCart } from "@/db/cart";
import { products } from "@/db/schema";
import { orderItemSchema, type OrderItemPayload } from "@/db/validation";
import { quoteItem, resolveOptions, type Quote } from "@/utils/pricing";

const selection = z.object({
  saved: z.string(),
  id: z.string(),
  photos: z.array(z.string()).min(1),
  size: orderItemSchema.shape.size,
  mode: z.enum(["move", "extra"]),
});

export type PrintSelection = z.infer<typeof selection>;
export type SizeQuote =
  | { ok: true; delta: number }
  | { ok: false; error: Extract<Quote, { ok: false }>["error"] | "changed" };

const changed = { ok: false, error: "changed" } as const;

export async function mixSizesAction(
  input: PrintSelection,
  confirmedDelta?: number,
): Promise<SizeQuote> {
  const { saved, id, photos, size, mode } = selection.parse(input);
  const cart = (await readCart())?.content;
  const items = cart?.items;
  const line = items?.find((item) => item.id === id);
  if (!items || cart?.saved !== saved || !line?.productId) return changed;

  const product = await getDb().query.products.findFirst({
    where: eq(products.id, line.productId),
  });
  if (!product || product.files.piecePerFile === false)
    return { ok: false, error: "product" };

  const source = quoteItem(product, line);
  if (!source.ok) return source;
  const dimensions = size.dimensions.join();
  if (source.item.size.dimensions.join() === dimensions)
    return { ok: false, error: "size" };

  const selected = new Set(photos);
  const files = source.item.files.items;
  const picked = files.filter((file) => selected.has(file.id));
  if (picked.length !== photos.length || selected.size !== photos.length)
    return changed;

  const options = JSON.stringify(source.item.configuration);
  const target = items.find((item) => {
    if (item.productId !== product.id || item === line) return false;
    const resolved = resolveOptions(product, item);
    return (
      resolved.size?.dimensions.join() === dimensions &&
      JSON.stringify(resolved.configuration) === options
    );
  });
  const existing = target && quoteItem(product, target);
  if (existing && !existing.ok) return existing;

  const remaining =
    mode === "move" ? files.filter((file) => !selected.has(file.id)) : files;
  const destination: OrderItemPayload = existing?.item ?? {
    id: remaining.length ? crypto.randomUUID() : id,
    productId: product.id,
    configuration: source.item.configuration,
    size,
    files: { pieces: 1, items: [] },
  };
  const originals = new Map(
    destination.files.items.map((file) => [file.s3Key, file]),
  );
  for (const file of picked) {
    const pieces = mode === "extra" ? 1 : (file.pieces ?? 1);
    const match = originals.get(file.s3Key);
    if (match) match.pieces = (match.pieces ?? 1) + pieces;
    else destination.files.items.push({ ...file, pieces });
  }
  const next = quoteItem(product, destination);
  if (!next.ok) return next;
  let delta = next.cents - (existing?.cents ?? 0);
  if (mode === "move") {
    delta -= source.cents;
    if (remaining.length) {
      source.item.files.items = remaining;
      const reduced = quoteItem(product, source.item);
      if (!reduced.ok) return reduced;
      delta += reduced.cents;
      items[items.indexOf(line)] = reduced.item;
    } else items.splice(items.indexOf(line), 1);
  }
  if (target) items[items.indexOf(target)] = next.item;
  else items.push(next.item);

  if (confirmedDelta !== undefined) {
    if (confirmedDelta !== delta) return changed;
    await editCart((current) => {
      if (current.saved !== saved) throw new Error("Cart changed");
      current.items = items;
    }, cart.id);
  }
  return { ok: true, delta };
}

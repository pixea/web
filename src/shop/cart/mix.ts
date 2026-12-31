"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import getDb from "@/db";
import { editCart, readCart, type ActiveCart } from "@/db/cart";
import { products } from "@/db/schema";
import {
  copyCountSchema,
  orderItemSchema,
  type ShoppingCartItem,
  type OrderItemPayload,
} from "@/db/validation";
import { quoteItem, resolveOptions, type Quote } from "@/utils/pricing";

import { quoteCart } from "@/shop/orders";
import { editorView } from "./editor";

const selection = z.object({
  saved: z.string(),
  id: z.string(),
  photos: z.array(z.string()).min(1),
  size: orderItemSchema.shape.size,
  mode: z.enum(["move", "extra"]),
});

export type PrintSelection = z.infer<typeof selection>;
export type SizeQuote =
  | {
      ok: true;
      delta: number;
      total: number;
      prints: number;
      previousPrints: number;
      before: number;
      saved?: string;
      undo?: string;
      view?: Awaited<ReturnType<typeof editorView>>;
    }
  | { ok: false; error: Extract<Quote, { ok: false }>["error"] | "changed" };

const changed = { ok: false, error: "changed" } as const;

export async function mixSizesAction(
  input: PrintSelection,
  confirmed?: SizeQuote,
): Promise<SizeQuote> {
  const { saved, id, photos, size, mode } = selection.parse(input);
  const active = await readCart();
  if (!active) return changed;
  const cart = active.content;
  const items = cart.items?.slice();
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
    if (
      item.productId !== product.id ||
      item === line ||
      item.comment ||
      line.comment ||
      item.needsConfirmation
    )
      return false;
    if (
      item.files?.items.some((existing) =>
        picked.some(
          (file) =>
            file.s3Key === existing.s3Key &&
            (file.crop?.x !== existing.crop?.x ||
              file.crop?.y !== existing.crop?.y),
        ),
      )
    )
      return false;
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
    ...(!remaining.length && line.comment && { comment: line.comment }),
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

  if (mode === "move") {
    if (remaining.length) {
      source.item.files.items = remaining;
      const reduced = quoteItem(product, source.item);
      if (!reduced.ok) return reduced;

      items[items.indexOf(line)] = reduced.item;
    } else items.splice(items.indexOf(line), 1);
  }
  if (line.needsConfirmation) {
    const original = items.find((i) => i.id === line.id);
    if (original) original.needsConfirmation = true;
    if (!remaining.length)
      Object.assign(next.item, { needsConfirmation: true });
  }
  if (target) items[items.indexOf(target)] = next.item;
  else items.push(next.item);

  return reviewChange(active, items, [id, next.item.id], "sizes", confirmed);
}

export async function batchCopiesAction(
  id: string,
  saved: string,
  quantity: number,
  confirmed?: SizeQuote,
): Promise<SizeQuote> {
  const count = copyCountSchema.parse(quantity);
  const active = await readCart();
  if (!active || active.content.saved !== saved) return changed;
  const items = active.content.items?.slice();
  const line = items?.find((item) => item.id === id);
  if (!items || !line?.productId || !line.files?.items.length) return changed;
  const product = await getDb().query.products.findFirst({
    where: eq(products.id, line.productId),
  });
  if (!product || product.files.piecePerFile === false)
    return { ok: false, error: "product" } as const;
  const next = quoteItem(product, {
    ...line,
    files: {
      pieces: count,
      items: line.files.items.map((file) => ({ ...file, pieces: count })),
    },
  });
  if (!next.ok) return next;
  items[items.indexOf(line)] = {
    ...next.item,
    needsConfirmation: line.needsConfirmation,
  };
  const quote = await reviewChange(active, items, [id], "copies", confirmed);
  if (confirmed && quote.ok && quote.saved)
    return {
      ...quote,
      view: await editorView(
        { ...active.content, saved: quote.saved },
        product,
        {
          ...next.item,
          needsConfirmation: line.needsConfirmation,
        },
      ),
    };
  return quote;
}

async function reviewChange(
  active: ActiveCart,
  items: ShoppingCartItem[],
  replaced: string[],
  kind: "sizes" | "copies",
  confirmed?: SizeQuote,
): Promise<SizeQuote> {
  const { content } = active;
  const [before, after] = await Promise.all([
    quoteCart(active),
    quoteCart({ ...active, content: { ...content, items } }),
  ]);
  if (!before || !after) return changed;
  const quote = {
    ok: true as const,
    delta: after.subtotal - before.subtotal,
    total: after.subtotal,
    previousPrints: before.lines.reduce((sum, line) => sum + line.quantity, 0),
    prints: after.lines.reduce((sum, line) => sum + line.quantity, 0),
    before: before.subtotal,
  };
  if (!confirmed) return quote;
  if (
    !confirmed.ok ||
    confirmed.delta !== quote.delta ||
    confirmed.total !== quote.total ||
    confirmed.prints !== quote.prints
  )
    return changed;
  const saved = await editCart((current) => {
    if (current.saved !== content.saved) throw new Error("Cart changed");
    current.undo = {
      id: crypto.randomUUID(),
      kind,
      replaced,
      before: current.items!.flatMap((line, index) =>
        replaced.includes(line.id!) ? [{ index, line }] : [],
      ),
    };
    current.items = items;
    // Prints moved to another size still belong to the described order.
    const { request } = current;
    if (request && replaced.some((id) => request.items.includes(id)))
      request.items = [...new Set([...request.items, ...replaced])];
  }, content.id);
  return { ...quote, saved: saved.saved, undo: saved.undo?.id };
}

export async function undoPrintAction(id: string) {
  await editCart((current, undo) => {
    if (!undo || undo.id !== id || !current.items)
      throw new Error("Cart changed");
    current.items = current.items.filter(
      (line) => !undo.replaced.includes(line.id!),
    );
    for (const { index, line } of undo.before)
      current.items.splice(index, 0, line);
  });
}

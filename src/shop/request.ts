import type {
  OrderItemFilePayload,
  ShoppingCart,
  ShoppingCartItem,
} from "@/db/validation";

export type NumberedFile = OrderItemFilePayload & { number: number };
export type OrderRequest = NonNullable<ShoppingCart["request"]>;

/** All uploaded and still uploading files of an item, in the chosen order. */
export function selection(item: ShoppingCartItem) {
  return (
    item.uploadOrder ??
    [...(item.files?.items ?? []), ...(item.pendingUploads ?? [])].map(
      (f) => f.id,
    )
  );
}

export const planned = (cart: ShoppingCart, id?: string) =>
  !!id && !!cart.request?.items.includes(id);

export const lastNumber = (request?: OrderRequest) =>
  Math.max(0, ...(request?.files.map((file) => file.number) ?? []));

/** Files not described yet. The next prompt covers them. */
export const draftOf = (cart: ShoppingCart) =>
  cart.items?.findLast(
    (item) =>
      !planned(cart, item.id) &&
      (item.needsConfirmation || !!item.pendingUploads?.length),
  );

/** What one prompt talks about: the new files of a draft, or the whole order
 *  described so far. Numbers keep counting across the order. */
export function scope(cart: ShoppingCart, id?: string) {
  const { request } = cart;
  if (id) {
    const line = cart.items?.find((item) => item.id === id);
    if (!line || planned(cart, id)) return;
    const first = lastNumber(request) + 1;
    const ids = selection(line);
    const uploaded = new Map(line.files?.items.map((f) => [f.id, f]));
    return {
      ids,
      numbers: ids.map((_, i) => first + i),
      files: ids.flatMap<NumberedFile>((id, i) => {
        const file = uploaded.get(id);
        return file ? [{ ...file, number: first + i }] : [];
      }),
      lines: [line],
      draft: true,
    };
  }
  if (!request?.files.length) return;
  return {
    ids: request.files.map((file) => file.id),
    numbers: request.files.map((file) => file.number),
    files: request.files,
    lines: cart.items?.filter((item) => planned(cart, item.id)) ?? [],
    draft: false,
  };
}
export type Scope = NonNullable<ReturnType<typeof scope>>;

export function ranges(numbers: number[]) {
  const all: [number, number][] = [];
  for (const n of numbers.toSorted((a, b) => a - b)) {
    const last = all.at(-1);
    if (last && n === last[1] + 1) last[1] = n;
    else if (!last || n > last[1]) all.push([n, n]);
  }
  return all;
}

/** "1, 2, 5–9" */
export const rangeLabel = (numbers: number[]) =>
  ranges(numbers)
    .map(([from, to]) =>
      from === to ? from : from + (to === from + 1 ? ", " : "–") + to,
    )
    .join(", ");

export function numbersOf(request: OrderRequest | undefined, ids: string[]) {
  const wanted = new Set(ids);
  return (
    request?.files.filter((f) => wanted.has(f.id)).map((f) => f.number) ?? []
  );
}

/** Uploaded and numbered, but in no item. These are not printed. */
export function unusedFiles(cart: ShoppingCart) {
  const used = new Set(
    cart.items?.flatMap((item) => item.files?.items.map((f) => f.id) ?? []),
  );
  return cart.request?.files.filter((file) => !used.has(file.id)) ?? [];
}

/** Removing a photo or an item also forgets its files, unless another item
 *  still prints them. Other numbers stay, so the request keeps its meaning. */
export function forgetFiles(cart: ShoppingCart, ids: string[]) {
  if (!cart.request) return;
  const gone = new Set(ids);
  const unused = new Set(unusedFiles(cart).map((file) => file.id));
  cart.request.files = cart.request.files.filter(
    (file) => !(gone.has(file.id) && unused.has(file.id)),
  );
  if (!cart.items?.length || !cart.request.files.length) delete cart.request;
}

/** A photo added to an item that is already part of the described order. */
export function numberFile(
  cart: ShoppingCart,
  itemId: string,
  file: OrderItemFilePayload,
) {
  if (
    !planned(cart, itemId) ||
    cart.request!.files.some(({ id }) => id === file.id)
  )
    return;
  cart.request!.files.push({ ...file, number: lastNumber(cart.request) + 1 });
}

export function mergeRequests(
  first?: OrderRequest,
  second?: OrderRequest,
): OrderRequest | undefined {
  if (!first || !second) return first ?? second;
  const offset = lastNumber(first);
  return {
    // The second text would point at the wrong numbers.
    text: first.text,
    items: [...first.items, ...second.items],
    files: [
      ...first.files,
      ...second.files.map((f) => ({ ...f, number: f.number + offset })),
    ],
  };
}

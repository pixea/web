import { galleryOffers } from "@/studios/server";
import { cache } from "react";
import { and, eq, asc } from "drizzle-orm";
import { auth } from "@/auth";
import db from "@/db";
import { products, users, type Product } from "@/db/schema";
import { accountOwner, guestOwner } from "./identity";
import { publicQuote, quote } from "./pricing";
import { editCart, readCart, startCart } from "@/db/cart";
import type {
  Photo,
  ShoppingCart,
  Choices,
  ShoppingCartItem,
} from "@/db/validation";

export async function customer(create = false) {
  const session = await auth();
  const user = session?.user;
  const owner = user?.id ? accountOwner(user.id) : await guestOwner(create);
  const email = user?.verified ? user.email?.toLowerCase() : undefined;
  const reduction = user?.id
    ? ((
        await db()
          .select({ value: users.reduction })
          .from(users)
          .where(eq(users.id, user.id))
          .get()
      )?.value ?? 0)
    : 0;
  return { owner, email, user, reduction };
}
export function productImage(image: string | null) {
  return image?.startsWith("/") && !image.startsWith("//")
    ? image
    : image?.startsWith("https://")
      ? image
      : "/products/" + (image || "custom.jpg");
}
export const catalog = cache(async () =>
  db()
    .select()
    .from(products)
    .where(eq(products.status, "active"))
    .orderBy(asc(products.created), asc(products.id)),
);
export function publicProduct(product: Product) {
  const { id, name, slug, description, size, image, files, configuration } =
    product;
  return {
    id,
    name,
    slug,
    description,
    size,
    image: productImage(image),
    files,
    configuration: configuration.map((c) =>
      c.type === "textarea"
        ? c
        : {
            ...c,
            options: c.options.map(({ id, name, description }) => ({
              id,
              name,
              description,
            })),
          },
    ),
  };
}
export type Offer = ReturnType<typeof publicProduct>;
export async function addLine(
  productId: string,
  photos: Photo[],
  source: NonNullable<ShoppingCartItem["source"]>,
) {
  const product = await db().query.products.findFirst({
    where: and(eq(products.id, productId), eq(products.status, "active")),
  });
  if (!product || !photos.length || photos.length > 500)
    throw new Error("Invalid selection");
  const item = quote(product, {
    productId,
    files: { items: photos, pieces: 1 },
    configuration: [],
  }).item;
  const active = (await readCart()) ?? (await startCart());
  const id = crypto.randomUUID();
  await editCart((cart) => {
    (cart.items ??= []).push({ ...item, id, revision: 0, source });
  }, active.content.id);
  return id;
}
export function normalize(row: ShoppingCartItem): Choices {
  const pieces = row.files?.pieces ?? 1;
  return {
    productId: row.productId ?? "",
    files: {
      pieces,
      items: (row.files?.items ?? []).map(
        ({ id, name, size, s3Key, hasThumbnail, metadata, pieces: n }) => ({
          id,
          name,
          size,
          s3Key,
          hasThumbnail,
          metadata,
          pieces: n ?? pieces,
        }),
      ),
    },
    size: row.size,
    configuration: (row.configuration ?? []).map((c) => ({
      ...c,
      value: c.value ?? "",
    })),
  };
}
export async function bag(
  cart: ShoppingCart | undefined,
  products: Product[],
  reduction: number,
) {
  const lines = cart?.items ?? [];
  const offers = await galleryOffers(
    Array.from(
      new Set(
        lines.flatMap((row) => (row.source ? [row.source.galleryId] : [])),
      ),
    ),
  );
  return lines.map((row) => {
    const item = normalize(row);
    const product = products.find((p) => p.id === item.productId);
    const offer = row.source && offers.get(row.source.galleryId);
    const percent =
      offer &&
      offer.studioId === row.source?.studioId &&
      item.files.items.every((f) => offer.originals.get(f.id) === f.s3Key)
        ? offer.percent
        : 0;
    return {
      id: row.id!,
      revision: row.revision ?? 0,
      source: row.source,
      item,
      quote: product ? quote(product, item, reduction, percent) : null,
    };
  });
}
export function visibleBag(rows: Awaited<ReturnType<typeof bag>>) {
  return rows.map(({ id, revision, item, source, quote: q }) => ({
    gallery: !!source,
    id,
    revision,
    item: q?.item ?? item,
    quote: q ? publicQuote(q) : null,
  }));
}
export type Bag = ReturnType<typeof visibleBag>;

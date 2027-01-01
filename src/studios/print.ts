import { studioGrant } from "@/shop/studio-pricing";
import { printDefaults } from "./offer";
import { activeProducts } from "@/shop/cart/editor";
import { readCart, startCart, editCart } from "@/db/cart";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { sharedGallery, originals } from "@/studios/server";
import { keyFor, printLimit, selectPhotos } from "@/studios/delivery";
import { getPhotos } from "@/utils/s3";
import { photoIdentity, storedCamera } from "@/utils/camera";
import { resolveOptions } from "@/utils/pricing";

export async function printSelection(
  id: string,
  revision: number,
  only: string | null,
  productId: string,
  updated: string,
  locale: Locales,
  ensureGuest?: () => Promise<void>,
  mode?: number | "describe",
) {
  const describe = mode === "describe";
  if (describe && !only) return;
  const sizeIndex = describe ? undefined : mode;
  const current = await sharedGallery(id);
  if (
    !current ||
    current.gallery.revision !== revision ||
    current.gallery.delivery === "selection" ||
    (only !== null && typeof only !== "string")
  )
    return;
  const selected = selectPhotos(await originals(id), only);
  if (!selected?.length) return;
  const offer = async () =>
    (await activeProducts(locale)).find(
      (p) =>
        p.id === productId &&
        p.updated === updated &&
        (sizeIndex === undefined ||
          (Number.isInteger(sizeIndex) && !!p.size.options[sizeIndex])) &&
        !printLimit(selected.length, p.files),
    );
  if (!(await offer())) return;
  const line = crypto.randomUUID();
  const grant = studioGrant(current.gallery);
  const bucket = getPhotos();
  const items = [];
  for (let i = 0; i < selected.length; i += 6) {
    const group = selected.slice(i, i + 6);
    const present = await Promise.all(
      group.map((photo) => bucket.head("original/" + keyFor(id, photo.id))),
    );
    for (const [j, photo] of group.entries()) {
      const object = present[j];
      if (object?.size !== photo.size) return;
      const { width, height } = object.customMetadata ?? {};
      items.push({
        ...photo,
        pieces: 1,
        s3Key: keyFor(id, photo.id),
        hasThumbnail: true,
        metadata: {
          ...photoIdentity(object),
          ...storedCamera(object.customMetadata?.camera),
          gallery: current.gallery.title,
          studioGrant: grant,
          studio: current.owner.name,
          ...(width && height
            ? { width: Number(width), height: Number(height) }
            : {}),
        },
      });
    }
  }
  let cart = await readCart();
  if (!cart) {
    await ensureGuest?.();
    cart = await startCart();
  }
  // Checking hundreds of originals can outlast the offer or invitation.
  const [product, delivery] = await Promise.all([offer(), sharedGallery(id)]);
  if (
    !product ||
    delivery?.gallery.revision !== revision ||
    delivery.gallery.delivery === "selection"
  )
    return;
  const dimensions =
    sizeIndex === undefined
      ? undefined
      : product.size.options[sizeIndex].dimensions;
  const entry = {
    id: line,
    productId,
    // Use the ordinary numbered-file request flow, including its confirmation gate.
    ...(describe && { needsConfirmation: true }),
    configuration: sizeIndex === undefined ? undefined : printDefaults(product),
    size: dimensions
      ? { dimensions: [dimensions[0], dimensions[1]] as [number, number] }
      : undefined,
    files: { pieces: 1, items },
  };
  const options = resolveOptions(product, entry);
  await editCart((draft) => {
    (draft.items ??= []).push({ ...entry, ...options });
  }, cart.content.id);
  return {
    id: line,
    url: getPathname({
      locale,
      href: {
        pathname: "/order/item/[id]",
        params: { id: line },
        query: {
          productId,
          ...(mode !== undefined && { flow: describe ? "describe" : "quick" }),
        },
      },
    }),
  };
}

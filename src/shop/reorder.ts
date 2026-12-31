import { startCart, editCart, readCart, CartExpired } from "@/db/cart";
import { personalOrder } from "@/shop/orders";
export async function repeatExpired(id: string) {
  const original = await personalOrder(id);
  if (
    !original ||
    !original.photoExpires ||
    original.photoExpires > Date.now() ||
    original.photoHold
  )
    return false;
  const bag = (await readCart()) ?? (await startCart());
  if (bag.access) return false;
  await editCart((draft) => {
    if (draft.share && draft.share.expires > new Date().getTime())
      throw new CartExpired();
    for (const { item } of original.snapshot.lines) {
      (draft.items ??= []).push({
        id: crypto.randomUUID(),
        productId: item.productId,
        size: item.size,
        configuration: item.configuration,
        replacementCopies: item.files.items.map(
          (f) => f.pieces ?? item.files.pieces ?? 1,
        ),
        files: { pieces: item.files.pieces, items: [] },
      });
    }
  }, bag.content.id);
  return true;
}

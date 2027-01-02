"use server";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import type { Locales } from "@/i18n/locales";
import { getPathname } from "@/i18n/routing";
import {
  saveProduct,
  generateProductDraftAction as generate,
  deleteProductAction as remove,
  arrangeProducts as arrange,
  restoreProduct as restore,
  showProduct as turn,
  type GenerateProductDraftState,
} from "@/shop/products/actions";

export async function saveProductAction(prev: unknown, form: FormData) {
  const result = await saveProduct(prev, form);
  if ("url" in result) redirect(result.url);
  return result;
}

export type { GenerateProductDraftState };
async function requireAccess<T extends { message?: string }>(result: T) {
  if (result.message === "forbidden") {
    const locale = await getLocale();
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/products`)}`);
  }
  return result;
}
export async function generateProductDraftAction(
  prev: GenerateProductDraftState | undefined,
  form: FormData,
) {
  return requireAccess(await generate(prev, form));
}
export async function deleteProductAction(prev: unknown, form: FormData) {
  const result = await requireAccess(await remove(prev, form));
  // The page of a deleted product is gone, so leave it right away.
  if (result.result === "success")
    redirect(
      getPathname({
        locale: (await getLocale()) as Locales,
        href: "/products",
      }),
    );
  return result;
}
export async function arrangeProducts(ids: string[]) {
  return arrange(ids);
}
export async function showProduct(
  id: string,
  updated: string,
  visible: boolean,
) {
  return turn(id, updated, visible);
}

export async function restoreProductAction(
  id: string,
  version: number,
  updated: string,
) {
  return restore(id, version, updated);
}

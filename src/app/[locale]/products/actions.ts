"use server";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";
import {
  saveProduct,
  generateProductDraftAction as generate,
  deleteProductAction as remove,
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
  return requireAccess(await remove(prev, form));
}

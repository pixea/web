"use server";

import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import getDb from "@/db";
import type { Locales } from "@/i18n/locales";
import { movePhotos, removePhotos, saveDetails } from "./actions";
import { printSelection } from "./print";
import { setSeen } from "./selections";
import { managedGallery } from "./server";

const refresh = () => revalidatePath("/[locale]/gallery/manage/[id]", "page");

export async function markSelection(
  id: string,
  selection: string,
  seen: boolean,
) {
  if (typeof selection !== "string" || !(await managedGallery(id)))
    return false;
  const saved = await setSeen(getDb().$client, id, selection, !!seen);
  refresh();
  return saved;
}

export async function editDetails(
  id: string,
  input: Parameters<typeof saveDetails>[1],
) {
  const saved = await saveDetails(id, input);
  refresh();
  return saved;
}

export async function groupPhotos(id: string, photos: string[], name: string) {
  const saved = await movePhotos(id, photos, name);
  refresh();
  return saved;
}

export async function dropPhotos(
  id: string,
  revision: number,
  photos: string[],
) {
  const saved = await removePhotos(id, revision, photos);
  refresh();
  return saved;
}

/** Puts photos of the photographer's own gallery into their cart. */
export async function orderPrints(
  id: string,
  revision: number,
  only: string | null,
  productId: string,
  updated: string,
) {
  const result = await printSelection(
    id,
    revision,
    only,
    productId,
    updated,
    (await getLocale()) as Locales,
    undefined,
    true,
  );
  if (result) redirect(result.url);
  return false;
}

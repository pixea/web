"use server";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { revalidatePath } from "next/cache";
import {
  createGallery as create,
  manage as edit,
  setPhotographer as setAccess,
} from "@/studios/actions";

export async function createGallery(form: FormData) {
  const id = await create(form);
  if (!id) return;
  redirect(
    getPathname({
      locale: (await getLocale()) as Locales,
      href: { pathname: "/gallery/manage/[id]", params: { id } },
    }),
  );
}

export async function manage(id: string, revision: number, form: FormData) {
  await edit(id, revision, form);
  revalidatePath("/[locale]/gallery/manage/[id]", "page");
}

export async function setPhotographer(userId: string, enabled: boolean) {
  await setAccess(userId, enabled);
  revalidatePath("/[locale]/users", "page");
}

"use server";
import { getLocale } from "next-intl/server";
import { redirect } from "next/navigation";
import { getPathname } from "@/i18n/routing";
import type { Locales } from "@/i18n/locales";
import { revalidatePath } from "next/cache";
import { createGallery as create, manage as edit } from "@/studios/actions";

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
  const saved = await edit(id, revision, form);
  revalidatePath("/[locale]/gallery/manage/[id]", "page");
  if (saved && form.get("operation") === "share")
    redirect(
      getPathname({
        locale: (await getLocale()) as Locales,
        href: {
          pathname: "/gallery/manage/[id]",
          params: { id },
          query: { tab: "sharing" },
        },
      }),
    );
}

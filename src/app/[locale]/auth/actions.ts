"use server";

import { can } from "@/lib/acl";
import { auth, signIn, signOut, unstable_update } from "@/auth";
import { googleLinkCookie } from "@/db/google";
import { error, success } from "@/lib/utils";
import { getLocale } from "next-intl/server";
import { destination } from "./destination";
import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { saveAccount } from "@/shop/account";
import { setAlerts, wantsAlerts } from "@/shop/staff-alerts";
import getDb from "@/db";

async function requestCode(formData: FormData) {
  const address = z.string().trim().email().safeParse(formData.get("email"));
  if (!address.success) return error("invalidEmail");
  const locale = await getLocale();
  const path = destination(formData.get("lastPath"), locale);
  try {
    await signIn("resend", {
      email: address.data,
      redirect: false,
      redirectTo: path,
    });
  } catch {
    return error("error");
  }
  return { locale, path };
}

export async function resendCodeAction(
  _prevState: unknown,
  formData: FormData,
) {
  const state = await requestCode(formData);
  return "path" in state ? success() : state;
}

export const sendCodeAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const jar = await cookies();
  const name = googleLinkCookie();
  if (jar.has(name))
    jar.delete({ name, path: "/", secure: name.startsWith("__Host-") });
  const state = await requestCode(formData);
  if (!("path" in state)) return state;
  redirect(
    `/${state.locale}/auth/verify?` +
      new URLSearchParams({ redirect: state.path }),
  );
};

export const saveAccountAction = async (
  _prevState: unknown,
  form: FormData,
) => {
  const result = await saveAccount(form);
  if (result.result === "error") {
    if (result.message === "forbidden") redirect("/auth");
    return result;
  }
  await unstable_update({});
  revalidatePath("/[locale]/auth", "page");
  return result;
};

export const alertsAction = async (on: boolean) => {
  const user = (await auth())?.user;
  if (!can(user, "backOffice") || !user.id || typeof on !== "boolean")
    return false;
  const db = getDb().$client;
  await setAlerts(db, user.id, on);
  revalidatePath("/[locale]/auth", "page");
  return (await wantsAlerts(db, user.id)) === on;
};

export const logoutAction = async () => {
  const cookieStore = await cookies();
  cookieStore.delete("email");

  await signOut();
};

"use server";

import { auth, signIn, signOut, unstable_update } from "@/auth";
import getDb from "@/db";
import { googleLinkCookie } from "@/db/google";
import { users } from "@/db/schema";
import { error, success } from "@/lib/utils";
import { eq } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { destination } from "./destination";
import { z } from "zod";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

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
  if (jar.has(name)) jar.delete({ name, path: "/", secure: name.startsWith("__Host-") });
  const state = await requestCode(formData);
  if (!("path" in state)) return state;
  redirect(
    `/${state.locale}/auth/verify?` +
      new URLSearchParams({ redirect: state.path }),
  );
};

export const saveAccountAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const session = await auth();

  if (!session?.user?.id) {
    redirect(`/auth`);
  }

  const country = formData.get("country");

  try {
    await getDb()
      .update(users)
      .set({
        name: formData.get("name") as string,
        company: formData.get("company") as string,
        companyId: formData.get("companyId") as string,
        taxId: formData.get("taxId") as string,
        vatId: formData.get("vatId") as string,
        phone: formData.get("phone") as string,
        address: {
          street: (formData.get("street") as string) || undefined,
          additional: (formData.get("additional") as string) || undefined,
          zip: (formData.get("zip") as string) || undefined,
          city: (formData.get("city") as string) || undefined,
          country:
            !country || country === "none" ? undefined : (country as string),
        },
      })
      .where(eq(users.id, session.user?.id));
  } catch (e) {
    return error("error", e);
  }

  await unstable_update({});

  return success();
};

export const logoutAction = async () => {
  const cookieStore = await cookies();
  cookieStore.delete("email");

  await signOut();
};

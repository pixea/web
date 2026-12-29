"use server";

import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { userSchema } from "@/db/validation";
import { withdraw } from "@/shop/consent";
import { error, success } from "@/lib/utils";
import { and, eq, sql } from "drizzle-orm";
import { getLocale } from "next-intl/server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

export const saveUserAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const session = await auth();
  const locale = await getLocale();

  if (session?.user.role !== "admin") {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const id = formData.get("id");
  const updated = formData.get("updated");
  if (typeof id !== "string" || typeof updated !== "string")
    return error("invalid");
  const read = (key: string) => String(formData.get(key) ?? "").trim() || null;
  const address = Object.fromEntries(
    ["street", "additional", "city", "zip", "country"]
      .map((key) => [key, read(key)])
      .filter(([, value]) => value),
  );
  const parsed = userSchema.omit({ emailVerified: true }).safeParse({
    name: read("name"),
    role: read("role"),
    email: read("email"),
    phone: read("phone"),
    company: read("company"),
    companyId: read("companyId"),
    taxId: read("taxId"),
    vatId: read("vatId"),
    image: read("image"),
    address,
  });
  if (!parsed.success) return error("invalid");
  try {
    const saved = await getDb()
      .update(users)
      .set({
        ...parsed.data,
        address: Object.keys(address).length ? parsed.data.address : null,
        emailVerified: sql`case when ${users.email}=${parsed.data.email} then ${users.emailVerified} end`,
      })
      .where(and(eq(users.id, id), eq(users.updated, updated)))
      .returning({ id: users.id, verified: users.emailVerified });
    if (!saved.length) return error("stale");
    // Consent belongs to the address it was given for.
    if (!saved[0].verified) await withdraw(getDb().$client, id);
  } catch {
    return error("failure");
  }

  revalidatePath("/[locale]/users", "layout");
  return success();
};

export const deleteUserAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const locale = await getLocale();
  const session = await auth();
  if (session?.user.role !== "admin") {
    redirect(`/auth?redirect=${encodeURIComponent(`/${locale}/users`)}`);
  }

  const id = formData.get("id") as string;

  try {
    await withdraw(getDb().$client, id);
    await getDb().delete(users).where(eq(users.id, id));
  } catch (e) {
    return error("error", e);
  }

  revalidatePath("/[locale]/users", "layout");

  return success();
};

import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { userSchema } from "@/db/validation";
import { withdraw } from "@/shop/consent";
import { setPhotographer } from "@/studios/actions";
import { error, success } from "@/lib/utils";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

export const saveUserAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const session = await auth();

  if (session?.user.role !== "admin") {
    return error("forbidden");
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
  // "Professional" is a customer who may have galleries and custom prices.
  // Staff can have the same benefits next to their admin role.
  const wanted = formData.has("access")
    ? formData.get("professional") === "yes"
    : undefined;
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
    if (wanted !== undefined) {
      const db = getDb().$client;
      const had = !!(await db
        .prepare("SELECT 1 FROM photographer WHERE userId=? AND enabled=1")
        .bind(id)
        .first());
      if (wanted !== had && !(await setPhotographer(id, wanted)) && wanted) {
        revalidatePath("/[locale]/users", "layout");
        return error("professionalUnverified");
      }
    }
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
  const session = await auth();
  if (session?.user.role !== "admin") {
    return error("forbidden");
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

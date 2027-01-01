import { can } from "@/lib/acl";
import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { userSchema } from "@/db/validation";
import { withdraw } from "@/shop/consent";
import { error, success } from "@/lib/utils";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";

export const saveUserAction = async (
  _prevState: unknown,
  formData: FormData,
) => {
  const session = await auth();

  if (!can(session?.user, "backOffice")) {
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
    roles: formData.getAll("roles"),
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
    const db = getDb();
    const studio = parsed.data.roles.includes("photographer");
    const save = db
      .update(users)
      .set({
        ...parsed.data,
        // Keep old workers and operator queries compatible during rollout.
        role: parsed.data.roles.includes("admin") ? "admin" : "customer",
        address: Object.keys(address).length ? parsed.data.address : null,
        emailVerified: sql`case when ${users.email}=${parsed.data.email} then ${users.emailVerified} end`,
      })
      .where(
        and(
          eq(users.id, id),
          eq(users.updated, updated),
          studio
            ? sql`${users.emailVerified} is not null and ${users.email}=${parsed.data.email}`
            : undefined,
        ),
      )
      .returning({ emailVerified: users.emailVerified })
      .toSQL();
    // The optimistic update, studio provisioning and share revocation must
    // all succeed together. A stale form must not alter any studio data.
    const d1 = db.$client;
    const [saved] = await d1.batch<{ emailVerified: number | null }>([
      d1.prepare(save.sql).bind(...save.params),
      studio
        ? d1
            .prepare(
              `INSERT INTO photographer (userId, enabled)
            SELECT ?,1 WHERE changes()=1
            ON CONFLICT(userId) DO UPDATE SET enabled=1`,
            )
            .bind(id)
        : d1
            .prepare(
              "UPDATE photographer SET enabled=0 WHERE userId=? AND changes()=1",
            )
            .bind(id),
      ...(studio
        ? []
        : [
            d1
              .prepare(
                "UPDATE gallery SET share=NULL,host=NULL,revision=revision+1 WHERE photographerId=? AND share IS NOT NULL AND changes()=1",
              )
              .bind(id),
          ]),
    ]);
    if (!saved.results.length) return error("stale");
    // Consent belongs to the address it was given for.
    if (!saved.results[0].emailVerified) await withdraw(getDb().$client, id);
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
  if (!can(session?.user, "backOffice")) {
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

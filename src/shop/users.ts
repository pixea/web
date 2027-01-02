import { assignedRoles, can } from "@/lib/acl";
import { auth } from "@/auth";
import getDb from "@/db";
import { users } from "@/db/schema";
import { userSchema } from "@/db/validation";
import { withdraw } from "@/shop/consent";
import { error, success } from "@/lib/utils";
import { and, eq, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { EMAIL, PHONE, whole } from "@/shop/contact";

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
  const beta = formData.get("mcpBeta");
  if (beta !== null && beta !== "true" && beta !== "false")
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
    const roles = assignedRoles(parsed.data.roles);
    const marker = crypto.randomUUID();
    const save = db
      .update(users)
      .set({
        ...parsed.data,
        roles,
        updated: marker,
        address: Object.keys(address).length ? parsed.data.address : null,
        emailVerified: sql`case when ${users.email}=${parsed.data.email} then ${users.emailVerified} end`,
      })
      .where(
        and(
          eq(users.id, id),
          eq(users.updated, updated),
          roles.length > 1 || beta === "true"
            ? sql`${users.emailVerified} is not null and ${users.email}=${parsed.data.email}`
            : undefined,
        ),
      )
      .returning({ emailVerified: users.emailVerified })
      .toSQL();
    // A unique marker is visible only within this atomic batch. Every
    // side effect is conditional on the optimistic account update succeeding.
    const d1 = db.$client;
    const target = "SELECT id FROM user WHERE id=? AND updated=?";
    const statements = [d1.prepare(save.sql).bind(...save.params)];
    statements.push(
      d1
        .prepare(
          roles.includes("photographer")
            ? `INSERT INTO photographer(userId) ${target} ON CONFLICT DO NOTHING`
            : `UPDATE gallery SET share=NULL,host=NULL,revision=revision+1
           WHERE photographerId IN (${target}) AND (share IS NOT NULL OR host IS NOT NULL)`,
        )
        .bind(id, marker),
    );
    // Keep an unchanged invitation (and its live grants). Changing the
    // login or explicitly opting out cascades to its grants and reviews.
    statements.push(
      d1
        .prepare(
          `DELETE FROM mcpBeta WHERE userId IN (
        ${target} AND (? OR emailVerified IS NULL OR email IS NOT mcpBeta.email)
      )`,
        )
        .bind(id, marker, beta === "false" ? 1 : 0),
    );
    if (beta === "true") {
      statements.push(
        d1
          .prepare(
            `INSERT INTO mcpBeta(userId,email)
          SELECT id,email FROM user WHERE id=? AND updated=? AND emailVerified IS NOT NULL
          ON CONFLICT(userId) DO NOTHING`,
          )
          .bind(id, marker),
      );
    }
    // Reassigning a role must not revive an old connection or invitation.
    for (const [role, server] of [
      ["admin", "admin"],
      ["photographer", "studio"],
    ] as const) {
      if (!roles.includes(role)) {
        statements.push(
          d1
            .prepare(
              `DELETE FROM mcpGrant WHERE principal IN (
             SELECT 'u:'||id FROM user WHERE id=? AND updated=?
           ) AND server=?`,
            )
            .bind(id, marker, server),
        );
      }
    }
    statements.push(
      d1
        .prepare(
          `UPDATE user SET updated=strftime('%Y-%m-%dT%H:%M:%fZ','now')
       WHERE id=? AND updated=?`,
        )
        .bind(id, marker),
    );
    const [saved] = await d1.batch<{ emailVerified: number | null }>(
      statements,
    );
    if (!saved.results.length) return error("stale");
    // Consent belongs to the address it was given for.
    if (!saved.results[0].emailVerified) await withdraw(getDb().$client, id);
  } catch {
    return error("failure");
  }

  revalidatePath("/[locale]/users", "layout");
  revalidatePath("/[locale]/auth", "page");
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

/** An account for somebody who orders by phone or in person. It becomes theirs
 *  once they sign in with a code sent to the same address. */
export async function addCustomer(input: {
  name: string;
  email: string;
  phone: string;
}): Promise<{ id: string } | "invalid" | "exists"> {
  if (!can((await auth())?.user, "backOffice")) return "invalid";
  const parsed = z
    .object({
      name: z.string().trim().min(1).max(160),
      email: z.string().trim().max(254).regex(whole(EMAIL)).toLowerCase(),
      phone: z.union([
        z.literal(""),
        z.string().trim().max(32).regex(whole(PHONE)),
      ]),
    })
    .safeParse(input);
  if (!parsed.success) return "invalid";
  const { name, email, phone } = parsed.data;
  const [created] = await getDb()
    .insert(users)
    .values({ name, email, phone: phone || null, roles: ["customer"] })
    .onConflictDoNothing()
    .returning({ id: users.id });
  revalidatePath("/[locale]/users", "page");
  return created ?? "exists";
}

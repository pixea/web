"use server";

import { can } from "@/lib/acl";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { history, saveShop, shopDetails } from "@/lib/shop-details";
import { fields, flatten, word, type Values } from "./fields";

function parse(input: unknown) {
  const values = (input ?? {}) as Partial<Values>;
  const nested: Record<string, unknown> = { seller: {}, shop: {} };
  for (const name of fields) {
    const [group, key] = name.split(".");
    if (key) (nested[group] as Record<string, unknown>)[key] = values[name];
    else nested[group] = values[name];
  }
  (nested.seller as Record<string, unknown>).country = "SK";
  return shopDetails.safeParse(nested);
}

const admin = async () => {
  const user = (await auth())?.user;
  return can(user, "backOffice") ? user : undefined;
};

/** Checks the values and returns them the way they would be saved. */
export async function checkDetails(input: unknown) {
  if (!(await admin())) return { error: "retry" } as const;
  const result = parse(input);
  if (!result.success)
    return {
      error: "invalid",
      fields: result.error.issues.map(({ path }) => path.join(".")),
    } as const;
  return { values: flatten(result.data) };
}

export async function saveDetails(
  input: unknown,
  revision: number,
  typed: string,
) {
  const user = await admin();
  if (!user?.id) return "retry";
  const result = parse(input);
  if (
    !result.success ||
    !Number.isSafeInteger(revision) ||
    typeof typed !== "string" ||
    typed.trim().toLowerCase() !== word
  )
    return "invalid";
  const db = getDb().$client;
  try {
    if (!(await history(db, 1))) return "unavailable";
    if (!(await saveShop(db, result.data, revision, user.id))) return "changed";
  } catch {
    return "retry";
  }
  revalidatePath("/", "layout");
  return "saved";
}

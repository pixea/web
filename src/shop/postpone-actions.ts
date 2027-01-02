"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { postpone } from "./postpone";
import { readPreferences } from "./settings/preferences";

const list = z.array(z.string().min(1).max(300)).min(1).max(40);

export async function postponeProblems(keys: string[], on: boolean) {
  const user = (await auth())?.user;
  const parsed = list.safeParse(keys);
  if (!can(user, "backOffice") || !user.id || !parsed.success) return false;
  const db = getDb().$client;
  const { hours } = await readPreferences(db);
  await postpone(db, parsed.data, on === true, user.id, hours);
  revalidatePath("/[locale]/orders", "layout");
  return true;
}

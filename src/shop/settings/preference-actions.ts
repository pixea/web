"use server";

import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { can } from "@/lib/acl";
import { merchant } from "../delivery";
import { savePreference, type PreferenceKey } from "./preferences";

export async function savePreferenceAction(
  key: PreferenceKey,
  value: unknown,
  revision: number,
) {
  const user = (await auth())?.user;
  if (!can(user, "backOffice") || !user.id || !Number.isSafeInteger(revision))
    return "retry";
  // Without a bank account nobody could pay any other way.
  if (
    key === "payments" &&
    !merchant() &&
    !(value as { collection?: unknown })?.collection
  )
    return "invalid";
  try {
    const result = await savePreference(
      getDb().$client,
      key,
      value,
      revision,
      user.id,
    );
    if (result === "saved") revalidatePath("/", "layout");
    return result;
  } catch {
    return "retry";
  }
}

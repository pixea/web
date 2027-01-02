"use server";

import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import {
  passwordDigest,
  sharedGallery,
  site,
  unlocked,
} from "@/studios/server";

/** Checks the password of a gallery this browser already has a link to. */
export async function unlockGallery(
  id: string,
  password: string,
): Promise<"open" | "wrong" | "wait"> {
  const current = await sharedGallery(id, undefined, true);
  if (!current || typeof password !== "string" || password.length > 60)
    return "wrong";
  const { gallery } = current;
  if (!gallery.password) return "open";
  const { ORDER_LIMIT } = getCloudflareContext().env;
  if (
    ORDER_LIMIT &&
    !(await ORDER_LIMIT.limit({ key: "gallery-pass:" + id })).success
  )
    return "wait";
  if (
    !timingSafeEqual(
      Buffer.from(passwordDigest(id, password)),
      Buffer.from(gallery.password),
    )
  )
    return "wrong";
  (await cookies()).set("gallery-pass-" + id, unlocked(gallery), {
    path: "/",
    httpOnly: true,
    secure: (await site()).protocol === "https://",
    sameSite: "lax",
  });
  return "open";
}

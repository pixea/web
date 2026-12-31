"use server";

import { cookies } from "next/headers";
import { shareCookie } from "@/db/phone";

/** Returns from a bag opened by a reminder email to the customer's own. */
export async function leaveSharedCartAction() {
  (await cookies()).delete(shareCookie);
}

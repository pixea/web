import { can } from "@/lib/acl";
import { auth } from "@/auth";
import getDb from "@/db";
import { capture, markSent } from "@/shop/accounting/month";

export async function exportEdition(period: string, revision: string) {
  const user = (await auth())?.user;
  if (
    !can(user, "backOffice") ||
    !user.id ||
    typeof period !== "string" ||
    typeof revision !== "string"
  )
    return null;
  return capture(getDb().$client, user.id, period, revision);
}

export async function sendEdition(period: string, revision: string | null) {
  const user = (await auth())?.user;
  if (
    !can(user, "backOffice") ||
    !user.id ||
    typeof period !== "string" ||
    (revision !== null && typeof revision !== "string")
  )
    return false;
  return markSent(getDb().$client, user.id, period, revision);
}

"use server";

import { can } from "@/lib/acl";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { fioCredentials } from "../fio";
import { enabled } from "../invoices/ledger";
import { discardRefund, prepareRefund, submitRefund } from "./ledger";

type Request =
  | {
      action: "prepare";
      creditId: string;
      recipient: { iban: string; beneficiary: string };
    }
  | { action: "discard" | "submit"; id: string };

export async function changeRefund(orderId: string, request: Request) {
  const user = (await auth())?.user;
  const bank = fioCredentials(process.env);
  if (
    !user?.id ||
    !can(user, "backOffice") ||
    !enabled(process.env) ||
    process.env.PIXEA_FIO_MODE !== "match" ||
    !bank ||
    typeof orderId !== "string" ||
    !request
  )
    return "invalid";
  const db = getDb().$client;
  let result;
  if (request.action === "prepare") {
    result = (await prepareRefund(
      db,
      orderId,
      request.creditId,
      user.id,
      request.recipient,
      bank,
    ))
      ? "ready"
      : "invalid";
  } else if (request.action === "discard") {
    result = (await discardRefund(db, orderId, request.id, user.id))
      ? "discarded"
      : "invalid";
  } else if (request.action === "submit") {
    result = await submitRefund(db, orderId, request.id, user.id, bank);
  } else return "invalid";
  revalidatePath("/[locale]/orders/[id]", "page");
  return result;
}

"use server";

import { can } from "@/lib/acl";
import {
  lookupTransfer,
  linkTransfer,
  type Target,
} from "@/shop/transfer-link";
import { enabled, reconcileAdvances } from "@/shop/invoices/ledger";
import { flush } from "@/shop/mail";
import { revalidatePath } from "next/cache";
import { auth } from "@/auth";
import getDb from "@/db";
import { reviewTransfer } from "@/shop/transfer-review";

export async function review(
  id: string,
  version: number,
  kind: "note" | "close",
  text: string,
) {
  const user = (await auth())?.user;
  if (!can(user, "backOffice") || !user.id) return false;
  const saved = await reviewTransfer(
    getDb().$client,
    id,
    user.id,
    version,
    kind,
    text,
  );
  revalidatePath("/[locale]/orders", "layout");
  return saved;
}

async function staffBank() {
  const user = (await auth())?.user;
  if (
    !can(user, "backOffice") ||
    !user.id ||
    process.env.PIXEA_ENVIRONMENT !== "production" ||
    process.env.PIXEA_FIO_MODE !== "match"
  )
    return;
  const iban = process.env.PIXEA_IBAN?.replace(/\s/g, "").toUpperCase();
  if (iban) return { actor: user.id, iban };
}

export async function findOrder(id: string, reference: string) {
  const staff = await staffBank();
  if (!staff) return null;
  return lookupTransfer(getDb().$client, id, reference, staff.iban);
}

export async function confirmLink(
  id: string,
  input: { target: Target; version: number; note?: string },
) {
  const staff = await staffBank();
  if (!staff) return false;
  const db = getDb().$client;
  if (!(await linkTransfer(db, id, input, staff.iban, staff.actor)))
    return false;
  if (enabled(process.env)) {
    try {
      const result = await reconcileAdvances(db, { orderId: input.target.id });
      if (result.issued) await flush(input.target.id);
    } catch {
      console.warn("Advance invoice pending");
    }
  }
  revalidatePath("/[locale]/orders", "layout");
  revalidatePath("/[locale]/receipt/[id]", "page");
  return true;
}

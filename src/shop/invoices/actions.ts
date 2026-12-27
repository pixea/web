"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { flush } from "../mail";
import { enabled, issue, resendInvoice } from "./ledger";
import type { Instruction } from "./model";

async function staff() {
  const user = (await auth())?.user;
  return user?.role === "admin" && enabled(process.env) && user.id;
}

async function refresh(orderId: string) {
  await flush(orderId).catch(() =>
    console.warn("Invoice notification pending"),
  );
  revalidatePath("/[locale]/orders/[id]", "page");
  revalidatePath("/[locale]/receipt/[id]", "page");
}

export async function confirmIssue(
  orderId: string,
  revision: number,
  request: Instruction,
) {
  const issuer = await staff();
  if (!issuer || typeof orderId !== "string" || !Number.isSafeInteger(revision))
    return false;
  try {
    await issue(
      getDb().$client,
      orderId,
      request,
      issuer,
      Date.now(),
      revision,
    );
  } catch {
    return false;
  }
  await refresh(orderId);
  return true;
}

export async function resend(orderId: string, id: string, nonce: string) {
  if (
    !(await staff()) ||
    typeof orderId !== "string" ||
    !z.uuid().safeParse(id).success ||
    !z.uuid().safeParse(nonce).success
  )
    return false;
  const queued = await resendInvoice(getDb().$client, orderId, id, nonce);
  if (queued) await refresh(orderId);
  return queued;
}

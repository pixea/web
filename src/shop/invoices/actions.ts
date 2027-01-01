"use server";

import { can } from "@/lib/acl";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { auth } from "@/auth";
import getDb from "@/db";
import { flush } from "../mail";
import { enabled, issue, resendInvoice } from "./ledger";
import { provider, ProviderError } from "../verteco/client";
import { checkDelivery, dispatch } from "../verteco/queue";
import type { Instruction } from "./model";

async function staff() {
  const user = (await auth())?.user;
  return can(user, "backOffice") && enabled(process.env) && user.id;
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
  structured = false,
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
      structured ? provider(process.env) : undefined,
    );
  } catch (error) {
    return error instanceof ProviderError ? error.code : false;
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

export async function reviewDelivery(
  orderId: string,
  id: string,
  send: boolean,
) {
  const client = provider(process.env);
  if (
    !client ||
    !(await staff()) ||
    typeof orderId !== "string" ||
    !z.uuid().safeParse(id).success ||
    typeof send !== "boolean"
  )
    return false;
  try {
    const operation = send ? dispatch : checkDelivery;
    await operation(getDb().$client, client, orderId, id);
    revalidatePath("/[locale]/orders/[id]", "page");
    return true;
  } catch {
    return false;
  }
}
